import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import banner from "@/app/assets/landing-page-banner.webp";
import logo from "@/app/assets/logo.png";
import logoCream from "@/app/assets/logo_cream.png";
import ThemeToggle from "@/app/components/theme-toggle";

// The page around the sign-in and create-password forms: a photo beside the form on large screens,
// the logo above it, and a way back. back is a link, or any other control (like signing out).
export default function AuthShell({ back, children }: { back: { href: string; label: string } | ReactNode; children: ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-1 bg-background">
      {/* Large screens show a photo beside the form. Phones skip it, so they don't download it. */}
      <div className="relative hidden lg:block lg:w-1/2 xl:w-[55%]">
        <Image
          src={banner}
          alt=""
          fill
          sizes="(min-width: 1280px) 55vw, 50vw"
          placeholder="blur"
          className="object-cover object-[85%_center]"
        />
        {/* The photo fades into Mocha behind the caption, so the cream text reads on any photo */}
        <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-[#5b4035] to-transparent px-12 pt-40 pb-12">
          <p className="max-w-md text-3xl leading-snug text-[#f8f2e8]">
            From everyday wear to custom prints made with your own design.
          </p>
        </div>
      </div>

      <div className="flex flex-1 flex-col px-5 py-4 sm:px-10">
        <div className="flex items-center justify-between">
          {back && typeof back === "object" && "href" in back ? (
            <Link href={back.href} className="-ml-2 flex items-center gap-1.5 rounded-lg p-2 text-brand hover:bg-primary/5">
              <ArrowLeft className="size-5" aria-hidden="true" />
              {back.label}
            </Link>
          ) : (
            back
          )}
          <div className="-mr-2 flex p-2">
            <ThemeToggle />
          </div>
        </div>

        {/* Phones keep the form high up, where the keyboard won't cover it */}
        <div className="flex flex-1 flex-col items-center pt-[6vh] pb-8 lg:justify-center lg:py-8">
          <div className="w-full max-w-sm">
            <Link href="/" className="mx-auto mb-10 block w-fit">
              {/* Lazy loading means only the logo for the current theme is downloaded. height is its
                  largest (sm:h-28), so the files sent are no bigger than that needs. */}
              <Image className="h-24 w-auto sm:h-28 dark:hidden" src={logo} height={112} alt="Kritayum" />
              <Image className="hidden h-24 w-auto sm:h-28 dark:block" src={logoCream} height={112} alt="Kritayum" />
            </Link>
            {children}
          </div>
        </div>
      </div>
    </main>
  );
}
