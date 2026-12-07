
import { getCurrentUser } from "./session.js";
import logoUrl from "../images/FInal CourseLen Logo Design.png";

const header = document.querySelector("[data-site-header]");

async function renderHeader() {
    if (!header) return;

    const currentPage = window.location.pathname;
    const user = await getCurrentUser();

    const links = [
        { label: "Home", href: "/" },
        { label: "Catalogue", href: "/pages/catalogue.html" },
        { label: "About", href: "/pages/about.html" }
    ];
    
if (user) {
    links.push({
        label: "Profile",
        href: "/pages/profile.html"
    });

    if (user.is_admin === true) {
        links.push({
            label: "Admin",
            href: "/pages/admin.html"
        });
    }
} else {
    links.push({
        label: "Log In",
        href: "/pages/auth/logIn_page.html"
    });
}

    const logo = document.createElement("a");
    logo.href = "/";
    logo.className = "site-logo";

    const logoImage = document.createElement("img");
    logoImage.src = logoUrl;
    logoImage.alt = "CourseLens Home";
    logo.appendChild(logoImage);

    const nav = document.createElement("nav");
    nav.setAttribute("aria-label", "Main navigation");

    links.forEach(({ label, href }) => {
        const link = document.createElement("a");
        link.href = href;
        link.textContent = label;

        if (currentPage === href) {
            link.setAttribute("aria-current", "page");
        }

        nav.appendChild(link);
    });

    header.replaceChildren(logo, nav);
}

renderHeader();