const dialog = document.createElement("dialog");
dialog.className = "lesson-image-dialog";
dialog.setAttribute("aria-labelledby", "lesson-image-title");
dialog.innerHTML = `
  <div class="lesson-image-panel">
    <header>
      <strong id="lesson-image-title">Lesson image</strong>
      <form method="dialog">
        <button class="button" autofocus>Close</button>
      </form>
    </header>
    <img alt="">
  </div>
`;
document.body.append(dialog);
const preview = dialog.querySelector("img");

dialog.addEventListener("click", (event) => {
  if (event.target === dialog) dialog.close();
});

for (const image of document.querySelectorAll("figure img")) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "lesson-image-trigger";
  button.setAttribute("aria-haspopup", "dialog");
  button.setAttribute("aria-label", image.alt ? `Enlarge image. ${image.alt}` : "Enlarge image");

  const label = document.createElement("span");
  label.textContent = "Enlarge";
  label.setAttribute("aria-hidden", "true");
  image.replaceWith(button);
  button.append(image, label);

  button.addEventListener("click", () => {
    const detail = { src: image.currentSrc || image.src, alt: image.alt };
    // The game handles this in the outer page so the image can fill its viewport.
    const request = new CustomEvent("lesson-image-open", { detail, bubbles: true, cancelable: true });
    if (!button.dispatchEvent(request)) return;

    preview.src = detail.src;
    preview.alt = detail.alt;
    button.focus({ preventScroll: true });
    dialog.showModal();
  });
}
