import { yardRoutes } from "../../../../../lib/server";

export function POST(request: Request): Promise<Response> {
  return yardRoutes.start(request);
}
