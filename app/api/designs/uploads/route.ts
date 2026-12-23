import { withAccount } from "@/app/lib/account-api";
import { designProblemResponse, isDesignProblem, startDesignUpload } from "@/app/lib/designs";
import { readJsonBody } from "@/app/lib/http";

// A link for uploading one image of a custom print's design straight to R2: { productId, area,
// type, bytes }. Signed-in customers only. The browser then sends the image to uploadUrl, exactly
// that type and size, and adds key to the cart item with the design.
export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;

  return withAccount(async (user) => {
    const link = await startDesignUpload(user._id, body);
    if (isDesignProblem(link)) return designProblemResponse(link);
    return Response.json(link, { headers: { "Cache-Control": "no-store" } });
  });
}
