"use client";

import { useEffect, useRef, useState } from "react";
import { Box } from "lucide-react";
import {
  getCached3DThumb,
  requestExercise3DThumb,
} from "@/lib/talktofitThumbCache";
import type { TalktoFitMuscleItem } from "@/components/TalktoFit3DPlayer";

interface TalktoFit3DThumbProps {
  clipId: string;
  sex?: "male" | "female";
  muscles?: TalktoFitMuscleItem[] | null;
  alt: string;
}

export function TalktoFit3DThumb({
  clipId,
  sex = "male",
  muscles,
  alt,
}: TalktoFit3DThumbProps) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);

  // Sync if clipId or sex changes
  useEffect(() => {
    const cached = getCached3DThumb(clipId, sex);
    setSrc(cached);
  }, [clipId, sex]);

  // Observe viewport intersection so only visible thumbnails render
  useEffect(() => {
    if (src) return;
    const el = boxRef.current;
    if (!el) return;

    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "140px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [src, clipId, sex]);

  useEffect(() => {
    if (!visible || src) return;
    let active = true;
    const shares = (muscles && muscles.length > 0
      ? muscles.map((m) => m.share)
      : [1]);
    requestExercise3DThumb(clipId, sex, shares).then((url) => {
      if (active && url) setSrc(url);
    });
    return () => {
      active = false;
    };
  }, [visible, src, clipId, sex, muscles]);

  return (
    <div
      ref={boxRef}
      title={`Ver ${alt} en 3D`}
      className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#2A2D36] bg-[radial-gradient(circle_at_50%_35%,#222733_0%,#0B0C0E_84%)] transition hover:border-[#ff5a4e]/65"
    >
      {src ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={alt}
            className="h-full w-full object-contain p-0.5"
          />
          <span className="pointer-events-none absolute bottom-0.5 right-0.5 rounded bg-[#0B0C0E]/85 px-1 text-[8px] font-extrabold tracking-wider text-[#E6C76B]">
            3D
          </span>
        </>
      ) : (
        <div className="flex flex-col items-center justify-center text-[#F4F2ED]">
          <Box className="h-4 w-4 text-[#ff5a4e] animate-pulse" />
          <span className="mt-0.5 text-[9px] font-extrabold tracking-widest text-[#E6C76B]">
            3D
          </span>
        </div>
      )}
    </div>
  );
}
