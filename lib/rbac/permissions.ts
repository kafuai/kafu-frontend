export const PERMISSIONS = {
  ALL: "*",

  ASSESSMENT_VIEW: "assessment.view",
  DISCOVERY_VIEW: "discovery.view",

  CORPORATE_BRAIN_VIEW: "corporate_brain.view",

  REQUESTS_VIEW: "requests.view",
  REQUESTS_VIEW_ALL: "requests.view_all",
  REQUESTS_MANAGE: "requests.manage",

  POLICIES_MANAGE: "policies.manage",

  EMPLOYEE_USE: "employee.use",

  PROFILE_VIEW: "profile.view",

  EMPLOYEE_EXPERINCE_USE: "employee-experince.use",
  PAYROLL_VIEW: "payroll.view",
  PAYROLL_EMPLOYEES_MANAGE: "payroll.employees.manage",
  PAYROLL_RUNS_MANAGE: "payroll.runs.manage",
  PAYROLL_RUNS_APPROVE: "payroll.runs.approve",
  PAYROLL_EXPORT: "payroll.export",

  ATTENDANCE_USE: "attendance.use",
  ATTENDANCE_MANAGE: "attendance.manage",
  ATTENDANCE_DEDUCTIONS_REVIEW: "attendance.deductions.review",
  DASHBOARD_USE: "dashboard.use",
  // Approval workflows: USE = see my inbox / decide steps assigned to me (authorization of each
  // decision still comes from the frozen workflow snapshot). MANAGE = configure workflows (HR/owner).
  APPROVALS_MANAGE: "approvals.manage",
  APPROVALS_VIEW: "approvals.view",

  HR_DASHBOARD_VIEW: "hr_dashboard.view",
  // Recruitment: VIEW = see jobs/candidates/dashboard, MANAGE = jobs + settings + AI actions,
  // REVIEW = change status / notes, CV_DOWNLOAD = signed CV links.
  RECRUITMENT_VIEW: "recruitment.view",
  RECRUITMENT_MANAGE: "recruitment.manage",
  RECRUITMENT_REVIEW: "recruitment.review",
  RECRUITMENT_CV_DOWNLOAD: "recruitment.cv.download",
  DEPARTMENTWS_VIEW: "departments.view", 
} as const;

export type Permission =
  (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ROLE_PERMISSIONS: Record<
  string,
  readonly Permission[]
> = {
  admin: [
    PERMISSIONS.ALL,
  ],

  owner: [
    PERMISSIONS.ASSESSMENT_VIEW,
    PERMISSIONS.DISCOVERY_VIEW,
    PERMISSIONS.CORPORATE_BRAIN_VIEW,
    PERMISSIONS.EMPLOYEE_USE,
    PERMISSIONS.REQUESTS_VIEW,
    PERMISSIONS.REQUESTS_VIEW_ALL,
    PERMISSIONS.REQUESTS_MANAGE,
    PERMISSIONS.POLICIES_MANAGE,
    PERMISSIONS.PROFILE_VIEW,
    PERMISSIONS.EMPLOYEE_EXPERINCE_USE,
    PERMISSIONS.PAYROLL_VIEW,
    PERMISSIONS.PAYROLL_EMPLOYEES_MANAGE,
    PERMISSIONS.PAYROLL_RUNS_MANAGE,
    PERMISSIONS.PAYROLL_RUNS_APPROVE,
    PERMISSIONS.PAYROLL_EXPORT,
    PERMISSIONS.ATTENDANCE_USE,
    PERMISSIONS.ATTENDANCE_MANAGE,
    PERMISSIONS.ATTENDANCE_DEDUCTIONS_REVIEW,
    PERMISSIONS.DASHBOARD_USE,
    PERMISSIONS.APPROVALS_MANAGE,
    PERMISSIONS.APPROVALS_VIEW,
    PERMISSIONS.HR_DASHBOARD_VIEW,
    PERMISSIONS.DEPARTMENTWS_VIEW,
    PERMISSIONS.RECRUITMENT_VIEW,
    PERMISSIONS.RECRUITMENT_MANAGE,
    PERMISSIONS.RECRUITMENT_REVIEW,
    PERMISSIONS.RECRUITMENT_CV_DOWNLOAD,
  ],
  manager: [
    PERMISSIONS.EMPLOYEE_USE,
    PERMISSIONS.REQUESTS_VIEW,
    PERMISSIONS.PROFILE_VIEW,
    PERMISSIONS.EMPLOYEE_EXPERINCE_USE,
    PERMISSIONS.ATTENDANCE_USE,
    PERMISSIONS.DASHBOARD_USE,
    PERMISSIONS.APPROVALS_VIEW,
  ],

  member: [
    PERMISSIONS.EMPLOYEE_USE,
    PERMISSIONS.EMPLOYEE_EXPERINCE_USE,
    PERMISSIONS.PROFILE_VIEW,
    PERMISSIONS.ATTENDANCE_USE,
    PERMISSIONS.DASHBOARD_USE,
  ],

  viewer: [],
};

export const ROUTE_PERMISSIONS: Record<string, Permission> = {
  "/assessment": PERMISSIONS.ASSESSMENT_VIEW,
  "/discovery": PERMISSIONS.DISCOVERY_VIEW,

  "/corporate-brain": PERMISSIONS.CORPORATE_BRAIN_VIEW,

  "/employee-experience/requests": PERMISSIONS.REQUESTS_VIEW,
  "/employee-experience/policies": PERMISSIONS.POLICIES_MANAGE,
  "/employee-experience/employee": PERMISSIONS.EMPLOYEE_USE,

  "/profile" : PERMISSIONS.PROFILE_VIEW,

  "/employee-experience" : PERMISSIONS.EMPLOYEE_EXPERINCE_USE,

  "/admin/organizations": PERMISSIONS.ALL,

  "/admin/user" : PERMISSIONS.ALL,
  "/admin": PERMISSIONS.ALL,

  "/attendance": PERMISSIONS.ATTENDANCE_USE,
  "/attendance/dashboard": PERMISSIONS.ATTENDANCE_MANAGE,
  "/attendance/setup": PERMISSIONS.ATTENDANCE_MANAGE,
  "/attendance/holidays": PERMISSIONS.ATTENDANCE_MANAGE,
  "/attendance/devices": PERMISSIONS.ATTENDANCE_MANAGE,
  "/attendance/deductions": PERMISSIONS.ATTENDANCE_DEDUCTIONS_REVIEW,

  "/dashboard": PERMISSIONS.DASHBOARD_USE,
  "/employee-experience/approvals": PERMISSIONS.APPROVALS_MANAGE,
  "/employee-experience/departments": PERMISSIONS.APPROVALS_VIEW,
  "/hr-dashboard": PERMISSIONS.HR_DASHBOARD_VIEW,

  "/recruitment": PERMISSIONS.RECRUITMENT_VIEW,
  "/recruitment/settings": PERMISSIONS.RECRUITMENT_MANAGE,
  "/recruitment/jobs/new": PERMISSIONS.RECRUITMENT_MANAGE,
};