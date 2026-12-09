import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const rootDir = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(rootDir, "index.html"),
        about: resolve(rootDir, "pages/about.html"),
        admin: resolve(rootDir, "pages/admin.html"),
        catalogue: resolve(rootDir, "pages/catalogue.html"),
        course: resolve(rootDir, "pages/course.html"),
        writeReview: resolve(rootDir, "pages/write-review.html"),
        professor: resolve(rootDir, "pages/professor.html"),
        profile: resolve(rootDir, "pages/profile.html"),
        profileAll: resolve(rootDir, "pages/profile-all.html"),
        forgotPassword: resolve(rootDir, "pages/auth/forgot-password.html"),
        login: resolve(rootDir, "pages/auth/logIn_page.html"),
        signup: resolve(rootDir, "pages/auth/signup_page.html"),
      },
    },
  },
});
