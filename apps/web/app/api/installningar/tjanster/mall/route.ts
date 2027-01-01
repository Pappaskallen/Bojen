import { serviceImportRoutes } from "../../../../../lib/server";

/** The template for the firm's services and prices. */
export function GET(request: Request): Promise<Response> {
  return serviceImportRoutes.template(request);
}
