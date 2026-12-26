import { fieldErrorsResponse, withAdmin } from "@/app/lib/admin";
import { readJsonBody } from "@/app/lib/http";
import { uploadProblem } from "@/app/lib/product-form";
import { photoUploadLink } from "@/app/lib/r2";

// A link for uploading one product photo straight to R2, given the photo's type and size in bytes.
// Admins only. The browser then sends the photo to uploadUrl, and adds key to the product (url shows it).
export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;

  return withAdmin("products", async () => {
    const { type, size } = body;
    if (typeof type !== "string" || typeof size !== "number" || !Number.isFinite(size)) {
      return fieldErrorsResponse({ images: "Choose a photo to upload" });
    }
    const problem = uploadProblem(type, size);
    if (problem) return fieldErrorsResponse({ images: problem });

    const link = await photoUploadLink(type);
    if (!link) {
      return Response.json(
        { error: "Photo uploads aren't set up yet. Add the R2 settings to .env.local.", reason: "uploads-off" },
        { status: 503 },
      );
    }
    return Response.json(link, { headers: { "Cache-Control": "no-store" } });
  });
}
