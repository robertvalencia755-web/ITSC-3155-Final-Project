
import type { ColumnType, Generated } from 'kysely';


export interface UsersTable {
  user_id: Generated<number>;
  username: string;
  email: string;
  password_hash: string;
  created_at: ColumnType<Date, string | undefined, never>;
  profile_picture: ColumnType<string, string | undefined, string>;
  saved_courses: ColumnType<number[], number[] | undefined, number[]>;
  is_admin: Generated<boolean>;
  uncc_email: ColumnType<string | null, string | null | undefined, string | null>;
  uncc_verified_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
}

export interface UnccVerificationsTable {
  user_id: number;
  uncc_email: string;
  code_hash: string;
  attempts: ColumnType<number, number | undefined, number>;
  created_at: ColumnType<Date, string | undefined, never>;
  expires_at: Date;
}

export interface SessionsTable {
  token_hash: string;
  user_id: number;
  created_at: ColumnType<Date, string | undefined, never>;
  expires_at: Date;
}

export interface DepartmentsTable {
  department_id: Generated<number>;
  department_name: string;
}

export interface ProfessorsTable {
  professor_id: Generated<number>;
  department_id: number;
  name: string;
}

export interface CoursesTable {
  course_id: Generated<number>;
  department_id: number;
  course_code: string;
  course_name: string;
}

export interface ProfessorCoursesTable {
  professor_id: number;
  course_id: number;
}

export interface ReviewsTable {
  review_id: Generated<number>;
  user_id: number;
  professor_id: number;
  course_id: number;
  date_written: ColumnType<string, string | undefined, string | undefined>;
  overall_rating: number;
  grade: string | null;
  difficulty: number;
  textbook_used: boolean;
  semester: string;
  workload: string | null;
  skills: string[] | null;
  time_commitment: number | null;
  usefulness: number;
  review_text: string | null;
  is_anonymous: Generated<boolean>;
}

export interface PasswordResetTokensTable {
  id: Generated<number>;
  user_id: number;
  token_hash: string;
  expires_at: Date;
  used_at: Date | null;
  created_at: ColumnType<Date, string | undefined, never>;
}

export type CourseRequestStatus = 'Pending' | 'Approved' | 'Rejected';

export interface CourseRequestsTable {
  request_id: Generated<number>;
  user_id: number;
  department_id: number;
  course_name: string;
  course_code: string | null;
  course_description: string;
  reason: string | null;
  status: ColumnType<CourseRequestStatus, CourseRequestStatus | undefined, CourseRequestStatus>;
  reviewed_by: number | null;
  reviewed_at: Date | null;
  rejection_reason: string | null;
  created_course_id: number | null;
  created_at: ColumnType<Date, string | undefined, never>;
}

export interface ProfessorRequestsTable {
  request_id: Generated<number>;
  user_id: number;
  department_id: number;
  course_id: number | null;
  professor_name: string;
  reason: string | null;
  status: ColumnType<CourseRequestStatus, CourseRequestStatus | undefined, CourseRequestStatus>;
  reviewed_by: number | null;
  reviewed_at: Date | null;
  rejection_reason: string | null;
  created_professor_id: number | null;
  created_at: ColumnType<Date, string | undefined, never>;
}

export interface Database {
  users: UsersTable;
  sessions: SessionsTable;
  password_reset_tokens: PasswordResetTokensTable;
  uncc_verifications: UnccVerificationsTable;
  departments: DepartmentsTable;
  professors: ProfessorsTable;
  courses: CoursesTable;
  professor_courses: ProfessorCoursesTable;
  reviews: ReviewsTable;
  course_requests: CourseRequestsTable;
  professor_requests: ProfessorRequestsTable;
}
