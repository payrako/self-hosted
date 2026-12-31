// A resize can replace an animation before its finished promise settles.
// Recheck the active document on each frame, including newly mounted controls.
export async function waitForVisualReady(page) {
  await page.waitForFunction(
    () =>
      document.fonts.status === "loaded" &&
      !document
        .getAnimations()
        .some(
          (animation) =>
            animation.playState === "running" &&
            animation.playbackRate !== 0 &&
            Number.isFinite(animation.effect?.getComputedTiming().endTime),
        ),
    undefined,
    { polling: "raf", timeout: 5000 },
  );
}
