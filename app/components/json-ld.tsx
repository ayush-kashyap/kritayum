import { jsonLd } from "@/app/lib/seo";

// Structured data for search engines, such as a product's price or the page's breadcrumb (see seo.ts)
export default function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(data) }} />;
}
