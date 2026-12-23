import Link from "next/link";
import { SearchX } from "lucide-react";
import { primaryButtonClass } from "@/app/components/forms/styles";
import StatusPage from "@/app/components/status-page";

// For an order, product, coupon or email that isn't there any more, inside the admin panel
export default function AdminNotFound() {
  return (
    <StatusPage
      as="div"
      code="404"
      icon={SearchX}
      title="That isn't here"
      actions={
        <Link href="/v1/admin" className={primaryButtonClass}>
          Back to the dashboard
        </Link>
      }
    >
      <p>It may have been deleted, or the link may be wrong. Search for it from its list instead.</p>
    </StatusPage>
  );
}
