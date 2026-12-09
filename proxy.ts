import {
  NextResponse,
  type NextRequest,
} from "next/server";

import {
  createServerClient,
} from "@supabase/ssr";

import {
  getRoutePermission,
  hasPermission,
} from "@/lib/rbac/authorization";

const protectedRoutes = [
  "/assessment",
  "/corporate-brain",
  "/discovery",
  "/employee-experience",
  "/admin",
  "/profile",
  "/payroll",
  "/attendance",
  "/dashboard",
  "/approvals",
  "/departments",
  "/hr-dashboard",
  "/recruitment",
];

const guestRoutes = [
  "/login",
  "/register",
  "/forgot-password",
  "/book-demo",
];

const onboardingRoutes = [
  "/assessment",
  "/discovery",
];

function matchesRoute(
  pathname: string,
  routes: readonly string[],
): boolean {
  return routes.some(
    (route) =>
      pathname === route ||
      pathname.startsWith(`${route}/`),
  );
}

function getSupabasePublicKey(): string {
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!key) {
    throw new Error(
      "Missing Supabase publishable or anonymous key.",
    );
  }

  return key;
}

type MembershipRow = {
  organization_id: string;
  role: string | null;

  organizations:
    | {
        id: string;
        company_id: string | null;
        assessment_completed: boolean | null;
        onboarding_completed: boolean | null;
      }
    | {
        id: string;
        company_id: string | null;
        assessment_completed: boolean | null;
        onboarding_completed: boolean | null;
      }[]
    | null;
};

type OrgRel = {
  is_active: boolean | null;
  assessment_completed: boolean | null;
  onboarding_completed: boolean | null;
};

type MembershipState = {
  role: string | null;
  hasMembership: boolean;
  isPlatformAdmin: boolean;
  hasSuspendedOrganization: boolean;
  assessmentCompleted: boolean;
  onboardingCompleted: boolean;
};

// استعلام واحد يغطي: الدور + الإيقاف + الـ onboarding
async function getMembershipState(
  supabase: ReturnType<typeof createServerClient>,
  userId: string,
): Promise<MembershipState | null> {
  const { data, error } = await supabase
    .from("organization_memberships")
    .select(
      "role, organizations(is_active, assessment_completed, onboarding_completed)",
    )
    .eq("user_id", userId);

  if (error) {
    console.error("Failed to load membership state:", error);
    return null;
  }

  const rows = (data ?? []) as unknown as Array<{
    role: string | null;
    organizations: OrgRel | OrgRel[] | null;
  }>;

  let role: string | null = null;
  let isPlatformAdmin = false;
  let hasSuspendedOrganization = false;
  let assessmentCompleted = false;
  let onboardingCompleted = false;

  for (const row of rows) {
    const org = Array.isArray(row.organizations)
      ? row.organizations[0]
      : row.organizations;

    if (row.role?.toLowerCase() === "admin") {
      role = "admin";
      isPlatformAdmin = true;
    } else if (!role && row.role) {
      role = row.role;
    }

    if (org?.is_active !== true) hasSuspendedOrganization = true;
    if (org?.assessment_completed === true) assessmentCompleted = true;
    if (org?.onboarding_completed === true) onboardingCompleted = true;
  }

  return {
    role,
    hasMembership: rows.length > 0,
    isPlatformAdmin,
    hasSuspendedOrganization,
    assessmentCompleted,
    onboardingCompleted,
  };
}

// كاش قصير في الذاكرة: يُستخدم فقط لطلبات /api (اللي تحتاج فحص الإيقاف فقط)
const STATE_TTL_MS = 30_000;
const stateCache = new Map<string, { value: MembershipState; expires: number }>();

async function getCachedMembershipState(
  supabase: ReturnType<typeof createServerClient>,
  userId: string,
): Promise<MembershipState | null> {
  const hit = stateCache.get(userId);
  if (hit && hit.expires > Date.now()) return hit.value;

  const value = await getMembershipState(supabase, userId);
  if (value) {
    if (stateCache.size > 5000) stateCache.clear();
    stateCache.set(userId, { value, expires: Date.now() + STATE_TTL_MS });
  }
  return value;
}
function redirectToPath(
  request: NextRequest,
  pathname: string,
): NextResponse {
  const url = request.nextUrl.clone();

  url.pathname = pathname;
  url.search = "";

  return NextResponse.redirect(url);
}

export async function proxy(
  request: NextRequest,
) {
  let response = NextResponse.next({
    request,
  });

  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL;

  if (!supabaseUrl) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL.",
    );
  }

  const supabase = createServerClient(
    supabaseUrl,
    getSupabasePublicKey(),
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },

        setAll(cookiesToSet) {
          cookiesToSet.forEach(
            ({ name, value }) => {
              request.cookies.set(
                name,
                value,
              );
            },
          );

          response = NextResponse.next({
            request,
          });

          cookiesToSet.forEach(
            ({ name, value, options }) => {
              response.cookies.set(
                name,
                value,
                options,
              );
            },
          );
        },
      },
    },
  );

    // يتحقق من JWT محلياً بدون رحلة شبكة (مع asymmetric keys)، ويجدد التوكن عند الحاجة
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = (claimsData?.claims?.sub as string | undefined) ?? null;

  const pathname = request.nextUrl.pathname;
  const isApi = pathname.startsWith("/api/");

  const isProtectedRoute = matchesRoute(pathname, protectedRoutes);
  const isGuestRoute = matchesRoute(pathname, guestRoutes);
  const isOnboardingRoute = matchesRoute(pathname, onboardingRoutes);

  let state: MembershipState | null = null;

  if (
    userId &&
    (isProtectedRoute || isApi) &&
    pathname !== "/organization-suspended"
  ) {
    state = isApi
      ? await getCachedMembershipState(supabase, userId)
      : await getMembershipState(supabase, userId);

    if (state === null) {
      return NextResponse.json(
        { error: "Unable to verify organization access." },
        { status: 503 },
      );
    }

    if (
      state.hasMembership &&
      !state.isPlatformAdmin &&
      state.hasSuspendedOrganization
    ) {
      if (isApi) {
        return NextResponse.json(
          { error: "This organization is suspended." },
          { status: 403 },
        );
      }
      return redirectToPath(request, "/organization-suspended");
    }
  }

  if (!userId && isProtectedRoute) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(loginUrl);
  }

  if (userId && isGuestRoute) {
    return redirectToPath(request, "/employee-experience");
  }

  if (userId && isProtectedRoute && state) {
    const { assessmentCompleted, onboardingCompleted, role } = state;

    if (!assessmentCompleted && pathname !== "/assessment") {
      return redirectToPath(request, "/assessment");
    }

    if (assessmentCompleted && !onboardingCompleted && !isOnboardingRoute) {
      return redirectToPath(request, "/discovery");
    }

    const routePermission = getRoutePermission(pathname);

    if (routePermission && (!role || !hasPermission(role, routePermission))) {
      return redirectToPath(request, "/unauthorized");
    }
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
