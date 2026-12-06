import { HomePage } from "../../features/home/home-page.ts";
import { SearchPage } from "../../features/search/search-page.ts";

export interface Route {
	page: () => void | Promise<void>;
	access?: "public" | "authenticated" | "admin";
}

export const routes: Record<string, Route> = {
	"/": {
		page: HomePage,
		access: "public",
	},
	"/profile": {
		page: async () =>
			(await import("../../features/profile/profile-page.ts")).ProfilePage(),
	},
	"/auth/signin": {
		page: async () =>
			(await import("../../features/auth/signin-page.ts")).SignInPage(),
		access: "public",
	},
	"/auth/signup": {
		page: async () =>
			(await import("../../features/auth/signup-page.ts")).SignUpPage(),
		access: "public",
	},
	"/auth/forgot-password": {
		page: async () =>
			(
				await import("../../features/auth/password-recovery-page.ts")
			).PasswordRecoveryPage(),
		access: "public",
	},
	"/auth/verify-email": {
		page: async () =>
			(
				await import("../../features/auth/email-verification-page.ts")
			).EmailVerificationPage(),
		access: "public",
	},
	"/reset-password": {
		page: async () =>
			(
				await import("../../features/auth/password-recovery-page.ts")
			).ResetPasswordPage(),
		access: "public",
	},
	"/create-post": {
		page: async () =>
			(
				await import("../../features/create-post/create-post-page.ts")
			).CreatePostPage(),
	},
	"/post-page": {
		page: async () =>
			(await import("../../features/post/post-page.ts")).PostPage(),
		access: "public",
	},
	"/search": {
		page: SearchPage,
		access: "public",
	},
	"/saved": {
		page: async () =>
			(await import("../../features/vault/vault-page.ts")).VaultPage(),
	},
	"/vault": {
		page: async () =>
			(await import("../../features/vault/vault-page.ts")).VaultPage(),
	},
	"/admin": {
		page: async () =>
			(
				await import("../../features/admin/pages/dashboard/admin-page.ts")
			).AdminPage(),
		access: "admin",
	},
	"/admin/users": {
		page: async () =>
			(
				await import("../../features/admin/pages/users/admin-users-page.ts")
			).AdminUsersPage(),
		access: "admin",
	},
	"/admin/posts": {
		page: async () =>
			(
				await import("../../features/admin/pages/posts/admin-posts-page.ts")
			).AdminPostsPage(),
		access: "admin",
	},
	"/admin/pending-posts": {
		page: async () =>
			(
				await import("../../features/admin/pages/pending-posts/admin-pending-posts-page.ts")
			).AdminPendingPostsPage(),
		access: "admin",
	},
	"/admin/courses": {
		page: async () =>
			(
				await import("../../features/admin/pages/courses/admin-courses-page.ts")
			).AdminCoursesPage(),
		access: "admin",
	},
	404: {
		access: "public",
		page: async () =>
			(
				await import("../../features/errors/not-found-page.ts")
			).NotFoundPage(),
	},
};
