const stage = document.querySelector(".stage");
const pointerMotion = matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");

function resetTilt() {
  stage.style.removeProperty("--tilt-x");
  stage.style.removeProperty("--tilt-y");
}

stage.addEventListener("pointermove", (event) => {
  if (!pointerMotion.matches || event.pointerType !== "mouse") return;
  const bounds = stage.getBoundingClientRect();
  const x = (event.clientX - bounds.left) / bounds.width - 0.5;
  const y = (event.clientY - bounds.top) / bounds.height - 0.5;
  stage.style.setProperty("--tilt-x", `${-y * 5}deg`);
  stage.style.setProperty("--tilt-y", `${x * 7}deg`);
});

stage.addEventListener("pointerleave", resetTilt);
pointerMotion.addEventListener("change", resetTilt);
