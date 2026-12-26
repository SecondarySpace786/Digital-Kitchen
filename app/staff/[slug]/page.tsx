import React, { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Utensils } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { StaffLoginForm } from "@/features/auth/StaffLoginForm";

async function StaffPortalContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const restaurant = await prisma.restaurant.findUnique({
    where: { slug, isActive: true },
    select: { id: true, name: true, slug: true, logoUrl: true },
  });

  if (!restaurant) {
    notFound();
  }

  return (
    <div className="mx-auto w-full max-w-md">
      <Link
        href="/login"
        className="mb-6 flex flex-col items-center justify-center gap-2 text-center"
      >
        {restaurant.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={restaurant.logoUrl}
            alt={restaurant.name}
            className="h-14 w-14 rounded-2xl border border-zinc-200 object-cover shadow-xs"
          />
        ) : (
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-900 text-amber-400 shadow-xs">
            <Utensils className="h-6 w-6" />
          </div>
        )}
        <div>
          <p className="text-lg font-bold tracking-tight text-zinc-900">
            {restaurant.name}
          </p>
          <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-800">
            Staff Login Portal
          </span>
        </div>
      </Link>

      <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8">
        <StaffLoginForm
          lockedRestaurantSlug={restaurant.slug}
          lockedRestaurantName={restaurant.name}
          defaultShowKeypad={true}
        />
        <div className="mt-4 border-t border-zinc-100 pt-3 text-center">
          <Link
            href="/login"
            className="text-xs font-medium text-zinc-500 hover:text-zinc-900"
          >
            Owner or different restaurant? Switch account →
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function RestaurantStaffLoginPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <div className="flex min-h-screen flex-col justify-center bg-[#f8f7f4] px-4 py-10 sm:px-6">
      <Suspense
        fallback={
          <div className="mx-auto w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm">
            <div className="mx-auto h-12 w-12 animate-pulse rounded-2xl bg-zinc-100" />
            <div className="mt-4 h-10 w-full animate-pulse rounded-xl bg-zinc-100" />
            <div className="mt-3 h-10 w-full animate-pulse rounded-xl bg-zinc-100" />
          </div>
        }
      >
        <StaffPortalContent params={params} />
      </Suspense>
    </div>
  );
}
