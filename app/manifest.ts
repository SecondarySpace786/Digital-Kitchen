import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "TableOS — Smart Restaurant Operating System",
    short_name: "TableOS",
    description:
      "Installable Restaurant Operating System for POS billing, kitchen display, QR ordering, delivery dispatch, and business intelligence.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#f8f7f4",
    theme_color: "#18181b",
    icons: [
      {
        src: "/og/logo.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/og/logo.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Point of Sale",
        short_name: "POS",
        url: "/dashboard/pos",
      },
      {
        name: "Live Orders",
        short_name: "Orders",
        url: "/dashboard/orders",
      },
      {
        name: "Kitchen Display",
        short_name: "Kitchen",
        url: "/dashboard/kitchen",
      },
    ],
  };
}
