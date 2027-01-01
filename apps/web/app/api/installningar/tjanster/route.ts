import { serviceImportRoutes } from "../../../../lib/server";

/** The firm's services and prices from an Excel file: check it, or save it. */
export function POST(request: Request): Promise<Response> {
  return serviceImportRoutes.upload(request);
}
