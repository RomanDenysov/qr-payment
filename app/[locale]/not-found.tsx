import { IconArrowLeft, IconMoodSad } from "@tabler/icons-react";
import type { Metadata } from "next";
import { useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "404",
  robots: {
    index: false,
    follow: false,
  },
};

export default function NotFoundPage() {
  const t = useTranslations("NotFound");

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 py-16 text-center">
      <IconMoodSad className="text-muted-foreground size-12" />
      <h1 className="text-foreground text-[28px] leading-9 font-semibold">
        {t("title")}
      </h1>
      <p className="text-muted-foreground max-w-md text-sm">
        {t("description")}
      </p>
      <Link className={cn(buttonVariants({ variant: "outline" }))} href="/">
        <IconArrowLeft />
        {t("back")}
      </Link>
    </div>
  );
}
