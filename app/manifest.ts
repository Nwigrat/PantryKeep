import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PantryKeep",
    short_name: "PantryKeep",
    description: "Household budget and meal planner",
    start_url: "/",
    display: "standalone",
    background_color: "#f6f8f6",
    theme_color: "#08654f",
    icons: [192, 512].map((n) => ({
      src: "/icon-" + n + ".png",
      sizes: n + "x" + n,
      type: "image/png",
    })),
  };
}
