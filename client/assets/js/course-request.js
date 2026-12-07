
import { API_URL, getCurrentUser } from "./session.js";

const form = document.querySelector("#course-request-form");
const loginMessage = document.querySelector("#request-login-message");
const departmentSelect = document.querySelector("#request-department");

const courseCode = document.querySelector("#request-course-code");
const courseName = document.querySelector("#request-course-name");

const submitButton = document.querySelector("#submit-course-request");
const feedback = document.querySelector("#course-request-feedback");

function showFeedback(message, isError = false) {
    feedback.textContent = message;
    feedback.classList.toggle("error", isError);
    feedback.hidden = false;
}

async function initializeCourseRequest() {
    const user = await getCurrentUser();

    if (!user) {
        loginMessage.hidden = false;
        return;
    }

    try {
        const response = await fetch(`${API_URL}/departments`);

        if (!response.ok) {
            throw new Error("Unable to load departments.");
        }

        const departments = await response.json();

        departments.forEach(department => {
            const option = document.createElement("option");

            option.value = department.department_id;
            option.textContent = department.department_name;

            departmentSelect.appendChild(option);
        });

        form.hidden = false;

    } catch (error) {
        showFeedback(error.message, true);
    }
}

form.addEventListener("submit", async event => {
    event.preventDefault();

    if (submitButton.disabled) return;

    const code = courseCode.value.trim();
    const name = courseName.value.trim();
    const departmentId = Number(departmentSelect.value);

    if (!code || !name || !departmentId) {
        showFeedback("Please complete all required fields.", true);
        return;
    }

    submitButton.disabled = true;
    submitButton.textContent = "Submitting...";
    feedback.hidden = true;

    try {
        const response = await fetch(`${API_URL}/courses`, {
            method: "POST",
            credentials: "include",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                course_code: code,
                course_name: name,
                department_id: departmentId
            })
        });

        const data = await response.json().catch(() => null);

        if (response.status === 401) {
            form.hidden = true;
            loginMessage.hidden = false;

            throw new Error("Your session has expired. Please log in again.");
        }

        if (!response.ok) {
            throw new Error(
                data?.error || "Unable to submit your course request."
            );
        }

        showFeedback(
            `${data.request.course_code} was submitted successfully! ` +
            "Your request is awaiting administrator approval."
        );

        form.reset();

    } catch (error) {
        showFeedback(error.message, true);

    } finally {
        submitButton.disabled = false;
        submitButton.textContent = "Submit Course Request";
    }
});

initializeCourseRequest();