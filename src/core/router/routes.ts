import { NotFoundPage } from "../../features/errors/not-found-page.ts";
import { SignInPage } from "../../features/auth/signin-page.ts";
import { SignUpPage } from "../../features/auth/signup-page.ts";
import { EmailVerificationPage } from "../../features/auth/email-verification-page.ts";
import {
	PasswordRecoveryPage,
	ResetPasswordPage,
} from "../../features/auth/password-recovery-page.ts";
import { HomePage } from "../../features/home/home-page.ts";
import { ProfilePage } from "../../features/profile/profile-page.ts";
import { CreatePostPage } from "../../features/create-post/create-post-page.ts";
import { PostPage } from "../../features/post/post-page.ts";
import { SearchPage } from "../../features/search/search-page.ts";
import { VaultPage } from "../../features/vault/vault-page.ts";
import { AdminPage } from "../../features/admin/pages/dashboard/admin-page.ts";
import { AdminUsersPage } from "../../features/admin/pages/users/admin-users-page.ts";
import { AdminPostsPage } from "../../features/admin/pages/posts/admin-posts-page.ts";
import { AdminPendingPostsPage } from "../../features/admin/pages/pending-posts/admin-pending-posts-page.ts";
import { AdminCoursesPage } from "../../features/admin/pages/courses/admin-courses-page.ts";

export interface Route {
	page: () => void;
	access?: "public" | "authenticated" | "admin";
}

export const routes: Record<string, Route> = {
	"/": {
		page: HomePage,
		access: "public",
	},
	"/profile": {
		page: ProfilePage,
	},
	"/auth/signin": {
		page: SignInPage,
		access: "public",
	},
	"/auth/signup": {
		page: SignUpPage,
		access: "public",
	},
	"/auth/forgot-password": {
		page: PasswordRecoveryPage,
		access: "public",
	},
	"/auth/verify-email": {
		page: EmailVerificationPage,
		access: "public",
	},
	"/reset-password": {
		page: ResetPasswordPage,
		access: "public",
	},
	"/create-post": {
		page: CreatePostPage,
	},
	"/post-page": {
		page: PostPage,
		access: "public",
	},
	"/search": {
		page: SearchPage,
		access: "public",
	},
	"/saved": {
		page: VaultPage,
	},
	"/vault": {
		page: VaultPage,
	},
	"/admin": {
		page: AdminPage,
		access: "admin",
	},
	"/admin/users": {
		page: AdminUsersPage,
		access: "admin",
	},
	"/admin/posts": {
		page: AdminPostsPage,
		access: "admin",
	},
	"/admin/pending-posts": {
		page: AdminPendingPostsPage,
		access: "admin",
	},
	"/admin/courses": {
		page: AdminCoursesPage,
		access: "admin",
	},
	404: {
		access: "public",
		page: NotFoundPage,
	},
};
