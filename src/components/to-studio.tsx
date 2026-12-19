"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * The old set-up, palette, step and save screens are now one studio. Their
 * addresses send the user there, so a reload or an old home-screen link
 * still finds the open painting.
 */
export default function ToStudio() {
  const router = useRouter();
  useEffect(() => router.replace("/studio"), [router]);
  return null;
}
