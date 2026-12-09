/** Friendly labels for activity_log action codes. */
export const ACTION_LABEL: Record<string, string> = {
  "auth.login": "Signed in",
  "auth.logout": "Signed out",
  "auth.password_reset": "Reset password",
  "profile.update": "Updated profile",
  "profile.change_password": "Changed password",
  "admin.user_created": "Created a user",
  "admin.user_activated": "Activated a user",
  "admin.user_deactivated": "Deactivated a user",
  "admin.user_role_changed": "Changed a user's role",
  "client.created": "Created a client",
  "client.updated": "Updated a client",
  "partner.created": "Added a partner",
  "partner.updated": "Updated a partner",
  "partner.imported": "Imported the partner catalogue",
  "project.created": "Created a project",
  "project.updated": "Updated a project",
  "project.imported": "Imported construction sites",
  "project.member_added": "Added a project member",
  "project.member_removed": "Removed a project member",
  "document.uploaded": "Uploaded a document",
  "folder.created": "Created a folder",
  "folder.renamed": "Renamed a folder",
  "folder.deleted": "Deleted a folder",
  "document_access.granted": "Granted Administration upload",
  "document_access.revoked": "Revoked Administration upload",
  "document.viewed": "Viewed a document",
  "document.downloaded": "Downloaded a document",
  "share.created": "Created a share link",
  "share.revoked": "Revoked a share link",
  "share.opened": "Opened via share link",
  "share.downloaded": "Downloaded via share link",
  "folder_share.created": "Created a folder share link",
  "folder_share.revoked": "Revoked a folder share link",
  "folder_share.opened": "Opened a shared folder",
  "folder_share.downloaded": "Downloaded from a shared folder",
  "course.created": "Created a course",
  "course.updated": "Updated a course",
  "course.published": "Published a course",
  "course.unpublished": "Unpublished a course",
  "course.deleted": "Deleted a course",
  "course.enrolled": "Enrolled in a course",
  "course.completed": "Completed a course",
  "lesson.created": "Added a lesson",
  "lesson.updated": "Updated a lesson",
  "lesson.deleted": "Deleted a lesson",
  "lesson_file.uploaded": "Uploaded a lesson PDF",
  "lesson_file.deleted": "Deleted a lesson PDF",
  "billing.upload_created": "Uploaded a MISA file",
  "billing.upload_deleted": "Deleted a MISA file",
  "billing.month_file_uploaded": "Uploaded a MISA month file",
  "billing.month_file_restored": "Restored a MISA month file version",
  "billing.upload_downloaded": "Downloaded a MISA file",
  "billing.catalog_refreshed": "Read MISA catalogs of month files",
  "billing.price_lines_saved": "Updated contract prices",
  "billing.prices_imported": "Imported a price table",
  "billing.prices_exported": "Exported the price table",
  "billing.calculated": "Calculated equipment rent",
  "billing.confirmed": "Confirmed a rent calculation",
  "billing.voided": "Voided a rent calculation",
  "billing.draft_deleted": "Deleted a draft calculation",
  "billing.exported": "Downloaded a rent calculation",
  "billing.contract_created": "Created a billing contract",
  "billing.contract_updated": "Updated a billing contract",
  "billing.contract_config_saved": "Updated contract prices",
  "billing.contract_deleted": "Deleted a billing contract",
  "billing.range_created": "Added a non-billable period",
  "billing.range_deleted": "Removed a non-billable period",
  "billing.compared": "Compared demo prices with the Excel tool",
};

/** Minimal shape of a next-intl translator (from useTranslations/getTranslations). */
type Translator = ((key: string) => string) & { has: (key: string) => boolean };

/** Translate an action code via the "Activity" message namespace. Action codes
 *  use dots (next-intl's key separator), so they map to underscore keys. */
export function labelForAction(t: Translator, action: string): string {
  const key = action.replace(/\./g, "_");
  return t.has(key) ? t(key) : action;
}

/** Actions offered in the admin activity filter, in a sensible order. */
export const FILTERABLE_ACTIONS = Object.keys(ACTION_LABEL);
