import {
  appUser,
  boat,
  boatOwnership,
  connect,
  customer,
  job,
  jobLine,
  serviceType,
} from "@bojen/db";
import { DEMO_TENANT_ID } from "@bojen/db/seed";
import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { signInOwner } from "./staff-login";

/** A person of their own, independent of the other tests. */
const VARV = "varvsagare@jonas-batservice.test"; // owner, used by no other test
const tenantId = DEMO_TENANT_ID;
const RUN = String(Date.now()).slice(-6);

/** A boat with its size, and a booked winter storage priced per m². */
async function seed() {
  const { db, close } = connect();
  try {
    await db.insert(appUser).values({ tenantId, name: "Vera Varv", role: "owner", email: VARV });
    const [kund] = await db
      .insert(customer)
      .values({ tenantId, name: `Varv Kund ${RUN}`, phone: `+46709${RUN}` })
      .returning();
    const [b] = await db
      .insert(boat)
      .values({
        tenantId,
        name: `Sjöbusen ${RUN}`,
        make: "Nimbus",
        model: "305",
        lengthM: "9.60",
        widthM: "3.20",
      })
      .returning();
    const [storage] = await db
      .insert(serviceType)
      .values({
        tenantId,
        name: `Vinterförvaring inomhus ${RUN}`,
        defaultDurationMinutes: 0,
        priceUnit: "per_m2",
        priceOre: 26_000,
      })
      .returning();
    if (!kund || !b || !storage) throw new Error("The test data was not created");
    await db.insert(boatOwnership).values({ tenantId, boatId: b.id, customerId: kund.id });
    const [j] = await db
      .insert(job)
      .values({
        tenantId,
        customerId: kund.id,
        boatId: b.id,
        serviceTypeId: storage.id,
        pipelineStatus: "booked",
      })
      .returning();
    if (!j) throw new Error("The job was not created");
    return { boatId: b.id, jobId: j.id };
  } finally {
    await close();
  }
}

test("the yard: a hall and a row, a boat stored, a work session and its invoice basis", async ({
  page,
}) => {
  const { boatId, jobId } = await seed();
  await signInOwner(page, VARV, "/varv");

  // The module is off until the firm turns it on. Wait for the page before looking.
  await expect(page.getByRole("heading", { name: "Varvet", level: 1 })).toBeVisible();
  const turnOn = page.getByRole("button", { name: "Slå på varvsmodulen" });
  if (await turnOn.isVisible()) await turnOn.click();
  await expect(page.getByRole("heading", { name: "Lägg till brygga eller hall" })).toBeVisible();

  // A hall, and a row in it for the season.
  const hall = `Hall ${RUN}`;
  await page.locator('select[name="typ"]').selectOption("hall");
  await page.getByLabel(/^Namn/).fill(hall);
  await page.getByRole("button", { name: "Lägg till brygga eller hall" }).click();
  await expect(page.locator(".notice")).toHaveText("Sparat.");
  await page.locator('select[name="yta"]').selectOption({ label: hall });
  await page.getByLabel(/^Radens namn/).fill("Rad A");
  await page.getByLabel(/^Antal platser/).fill("3");
  await page.getByRole("button", { name: "Lägg till rad" }).click();
  await expect(page.locator(".notice")).toHaveText("Sparat.");

  // The boat on spot 2.
  await page.locator('select[name="bat"]').selectOption(boatId);
  await page.locator('select[name="rad"]').selectOption({ label: `${hall}: Rad A` });
  await page.getByLabel(/^Plats\b/).fill("2");
  await page.getByRole("button", { name: "Ställ in" }).click();
  const area = page.getByRole("region", { name: hall });
  await expect(area.getByRole("listitem")).toContainText(`Plats 2 Sjöbusen ${RUN}`);
  await expect(area).toContainText("1 av 3 platser");

  // A work session on the job: started, then closed with the text and a part.
  await page.goto("/varv/pass");
  await page.locator('select[name="jobb"]').selectOption(jobId);
  await page.getByRole("button", { name: "Starta pass" }).click();
  await expect(page.getByRole("region", { name: "Ditt pass" })).toBeVisible();
  await page.getByLabel(/^Vad gjorde du/).fill("Tvättat skrovet och konserverat motorn");
  await page.getByLabel(/^Delar/).fill("21951346; Impeller; 1");
  await page.getByRole("button", { name: "Avsluta passet" }).click();
  await expect(page.locator(".notice")).toHaveText("Sparat.");

  // The work order shows the session and proposes the basis; approving puts it on the job.
  await page.goto(`/varv/order/${jobId}`);
  await expect(page.getByText("Tvättat skrovet och konserverat motorn")).toBeVisible();
  const basis = page.getByRole("region", { name: "Förslag till fakturaunderlag" });
  await expect(basis).toContainText("21951346 Impeller");
  await expect(basis).toContainText("9,6 × 3,2 m = 30,8 m²");
  await page.getByRole("button", { name: "Godkänn och lägg på underlaget" }).click();
  await expect(page.locator(".notice")).toContainText("lagda på fakturaunderlaget");
  await expect(basis).toContainText("Inget nytt att lägga på underlaget.");

  const { db, close } = connect();
  try {
    const lines = await db.select().from(jobLine).where(eq(jobLine.jobId, jobId));
    expect(lines.map((l) => l.unitPriceOre)).toContain(801_000);
  } finally {
    await close();
  }
});
