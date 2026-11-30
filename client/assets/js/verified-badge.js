import { createElement, Pickaxe } from "lucide";
import "../css/verified-badge.css";

// The pickaxe "Verified" pill for a UNC Charlotte student who confirmed their school email.
// Usage: nameElement.after(verifiedBadge()) when user.uncc_verified is true.
export function verifiedBadge() {
  const badge = document.createElement("span");
  badge.className = "verified-badge";
  badge.title = "Verified UNC Charlotte student";

  const icon = createElement(Pickaxe);
  icon.setAttribute("aria-hidden", "true");

  const label = document.createElement("span");
  label.textContent = "Verified";

  badge.append(icon, label);
  return badge;
}

// Puts the badge right after element when verified is true, and removes it otherwise.
// Safe to call again whenever the status changes.
export function showVerifiedBadge(element, verified) {
  const next = element.nextElementSibling;
  const existing = next?.classList.contains("verified-badge") ? next : null;
  if (verified && !existing) {
    element.after(verifiedBadge());
  } else if (!verified && existing) {
    existing.remove();
  }
}
