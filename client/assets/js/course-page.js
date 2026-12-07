
import { API_URL, clearLegacySavedStorage, getCurrentUser, savedCoursesKey } from "./session.js";

const courseId = new URLSearchParams(window.location.search).get("id");

const courseName = document.getElementById("course-name");
const courseCode = document.getElementById("course-code");
const courseDepartment = document.getElementById("course-department");
const professorList = document.getElementById("professor-list");
const reviewsList = document.getElementById("reviews-list");
const saveButton = document.getElementById("save-course");

// Display a message if the page was opened without a course ID.
if (!courseId || !/^\d+$/.test(courseId)) {
    showPageError("Invalid or missing course ID.");
} else {
    loadCoursePage();
}

function showPageError(message) {
    courseName.textContent = message;
    courseDepartment.textContent = "";
    courseCode.textContent = "";
    professorList.textContent = message;
    reviewsList.textContent = message;

    if (saveButton) {
        saveButton.disabled = true;
    }
}

// Fetch course information and reviews.
async function loadCoursePage() {
    try {
        const [courseResponse, reviewsResponse] = await Promise.all([
            fetch(`${API_URL}/courses/${courseId}`),
            fetch(`${API_URL}/courses/${courseId}/reviews`)
        ]);

        if (!courseResponse.ok) {
            throw new Error(
                courseResponse.status === 404
                    ? "Course not found."
                    : "Failed to load course information."
            );
        }

        if (!reviewsResponse.ok) {
            throw new Error("Failed to load course reviews.");
        }

        const course = await courseResponse.json();
        const reviews = await reviewsResponse.json();

        displayCourseInformation(course);
        displayProfessors(course.professors);
        displayReviews(reviews);

        document.title = `CourseLens - ${course.course_code}`;
    } catch (error) {
        console.error("Error loading course page:", error);

        courseName.textContent = "Unable to load course";
        courseDepartment.textContent = "";
        courseCode.textContent = "";
        professorList.textContent = error.message;
        reviewsList.textContent = error.message;
    }
}

// Display the course name, code, and department.
function displayCourseInformation(course) {
    courseName.textContent = course.course_name;
    courseCode.textContent = course.course_code;
    courseDepartment.textContent = course.department_name;
}

// Display the professors who teach this course.
function displayProfessors(professors) {
    professorList.replaceChildren();

    if (!professors || professors.length === 0) {
        professorList.textContent = "No professors are listed for this course.";
        return;
    }

    professors.forEach((professor) => {
        const professorElement = document.createElement("div");
        professorElement.className = "professor-info";

        const avatar = document.createElement("div");
        avatar.className = "professor-avatar";
        avatar.textContent = professor.name.charAt(0).toUpperCase();

        const information = document.createElement("div");

        const nameLink = document.createElement("a");
        nameLink.href = `/pages/professor.html?id=${encodeURIComponent(professor.professor_id)}`;
        nameLink.className = "professor-name-link";
        nameLink.textContent = professor.name;

        const name = document.createElement("h3");
        name.appendChild(nameLink);

        const description = document.createElement("p");
        description.textContent = "Course instructor";

        information.append(name, description);
        professorElement.append(avatar, information);

        professorList.appendChild(professorElement);
    });
}

// Display student reviews.
function displayReviews(reviews) {
    reviewsList.replaceChildren();

    if (!reviews || reviews.length === 0) {
        reviewsList.textContent = "There are no reviews for this course yet.";
        return;
    }

    reviews.forEach((review) => {
        const reviewElement = document.createElement("div");
        reviewElement.className = "review";

        const heading = document.createElement("h3");
        heading.textContent = review.username || "Anonymous student";

        const details = document.createElement("p");
        const rating = review.overall_rating == null
            ? "No rating"
            : `${review.overall_rating}/5`;

        const semester = review.semester || "Unknown semester";
        const professor = review.professor_name || "Unknown professor";

        details.textContent = `${rating} · ${semester} · ${professor}`;

        const reviewText = document.createElement("p");
        reviewText.textContent =
            review.review_text || "No written comment provided.";

        reviewElement.append(heading, details, reviewText);
        reviewsList.appendChild(reviewElement);
    });
}

// Save and unsave the currently displayed course for the signed-in user.
async function initSaveCourseButton() {
    if (!saveButton || !courseId || !/^\d+$/.test(courseId)) return;

    clearLegacySavedStorage();

    const user = await getCurrentUser();
    if (!user || !user.user_id) {
        saveButton.textContent = "☆ Save Course";
        saveButton.classList.remove("saved");
        saveButton.setAttribute("aria-pressed", "false");
        saveButton.addEventListener("click", () => {
            const next = encodeURIComponent(window.location.pathname + window.location.search);
            window.location.assign(`/pages/auth/logIn_page.html?next=${next}`);
        });
        return;
    }

    const currentUserId = String(user.user_id);
    localStorage.setItem("current_user_id", currentUserId);
    const storageKey = savedCoursesKey(currentUserId);

    let savedCourses = [];

    try {
        const storedCourses = JSON.parse(
            localStorage.getItem(storageKey) || "[]"
        );

        if (Array.isArray(storedCourses)) {
            savedCourses = storedCourses.map(String);
        }
    } catch {
        savedCourses = [];
    }

    function updateSaveButton() {
        const isSaved = savedCourses.includes(String(courseId));

        saveButton.textContent = isSaved ? "★ Saved" : "☆ Save Course";
        saveButton.classList.toggle("saved", isSaved);
        saveButton.setAttribute("aria-pressed", String(isSaved));
    }

    updateSaveButton();

    // Sync from the signed-in user's backend saved courses
    fetch(`${API_URL}/users/${currentUserId}/saved-courses`)
        .then((r) => (r.ok ? r.json() : []))
        .then((courses) => {
            if (Array.isArray(courses)) {
                savedCourses = courses.map((c) => String(c.course_id));
                localStorage.setItem(storageKey, JSON.stringify(savedCourses));
                updateSaveButton();
            }
        })
        .catch(() => {});

    saveButton.addEventListener("click", () => {
        const strId = String(courseId);
        const isSaved = savedCourses.includes(strId);
        if (isSaved) {
            savedCourses = savedCourses.filter((id) => id !== strId);
        } else {
            savedCourses.push(strId);
        }

        localStorage.setItem(storageKey, JSON.stringify(savedCourses));

        updateSaveButton();

        // Sync with server in background
        const method = isSaved ? "DELETE" : "POST";
        fetch(`${API_URL}/users/${currentUserId}/saved-courses/${strId}`, {
            method,
        }).catch(() => {});
    });
}

initSaveCourseButton();
