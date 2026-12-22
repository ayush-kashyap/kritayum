import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import banner from "@/app/assets/landing-page-banner.webp";
import logo from "@/app/assets/logo.svg";
import logoCream from "@/app/assets/logo_cream.svg";
import ThemeToggle from "@/app/components/theme-toggle";
import { safeReturnPath } from "@/app/lib/return-path";
import { isSignedIn } from "@/app/lib/session";
import LoginForm from "./login-form";

export const metadata: Metadata = {
  title: "Sign in | Kritayum",
  description: "Sign in to Kritayum or create an account with a code sent to your email.",
  // Sign-in pages shouldn't show up in search results
  robots: { index: false },
};

// The page checks the session before it renders, so a signed-in customer is redirected
// straight away instead of seeing the form first
export const instant = false;

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const returnPath = safeReturnPath((await searchParams).next);
  if (await isSignedIn()) redirect(returnPath);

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
          <Link
            href={returnPath}
            className="-ml-2 flex items-center gap-1.5 rounded-lg p-2 text-brand hover:bg-primary/5"
          >
            <ArrowLeft className="size-5" aria-hidden="true" />
            Back to shop
          </Link>
          <div className="-mr-2 flex p-2">
            <ThemeToggle />
          </div>
        </div>

        {/* Phones keep the form high up, where the keyboard won't cover it */}
        <div className="flex flex-1 flex-col items-center pt-[6vh] pb-8 lg:justify-center lg:py-8">
          <div className="w-full max-w-sm">
            <Link href="/" className="mx-auto mb-10 block w-fit">
              {/* Lazy loading means only the logo for the current theme is downloaded */}
              <Image className="h-24 w-auto sm:h-28 dark:hidden" src={logo} alt="Kritayum" />
              <Image className="hidden h-24 w-auto sm:h-28 dark:block" src={logoCream} alt="Kritayum" />
            </Link>
            <LoginForm returnPath={returnPath} />
          </div>
        </div>
      </div>
    </main>
  );
}
