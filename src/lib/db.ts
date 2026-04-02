import Database from "@tauri-apps/plugin-sql";

let dbInstance: Database | null = null;

async function getDb(): Promise<Database> {
  if (!dbInstance) {
    dbInstance = await Database.load("sqlite:s-switch.db");
  }
  return dbInstance;
}

// --- Projects ---

export interface ProjectRow {
  id: string;
  name: string;
  path: string;
  description: string | null;
  pinned: number; // SQLite boolean
  created_at: string;
}

export async function dbListProjects(): Promise<ProjectRow[]> {
  const db = await getDb();
  return db.select<ProjectRow[]>("SELECT * FROM projects ORDER BY created_at DESC");
}

export async function dbInsertProject(id: string, name: string, path: string, description?: string): Promise<void> {
  const db = await getDb();
  await db.execute(
    "INSERT INTO projects (id, name, path, description) VALUES ($1, $2, $3, $4)",
    [id, name, path, description ?? null],
  );
}

export async function dbUpdateProjectDescription(id: string, description: string): Promise<void> {
  const db = await getDb();
  await db.execute("UPDATE projects SET description = $1 WHERE id = $2", [description, id]);
}

export async function dbDeleteProject(id: string): Promise<void> {
  const db = await getDb();
  await db.execute("DELETE FROM projects WHERE id = $1", [id]);
}

// --- Installations ---

export interface InstallationRow {
  id: string;
  resource_id: string;
  resource_name: string;
  category: string;
  platform: string;
  scope: string;
  project_id: string | null;
  symlink_path: string;
  target_path: string;
  created_at: string;
}

export async function dbGetResourceInstallations(
  resourceName: string,
  category: string,
): Promise<InstallationRow[]> {
  const db = await getDb();
  return db.select<InstallationRow[]>(
    "SELECT * FROM installations WHERE resource_name = $1 AND category = $2",
    [resourceName, category],
  );
}

export async function dbInsertInstallation(row: {
  id: string;
  resourceName: string;
  category: string;
  platform: string;
  scope: string;
  projectId: string | null;
  symlinkPath: string;
  targetPath: string;
}): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO installations (id, resource_id, resource_name, category, platform, scope, project_id, symlink_path, target_path)
     VALUES ($1, '', $2, $3, $4, $5, $6, $7, $8)`,
    [row.id, row.resourceName, row.category, row.platform, row.scope, row.projectId, row.symlinkPath, row.targetPath],
  );
}

export async function dbDeleteInstallation(id: string): Promise<void> {
  const db = await getDb();
  await db.execute("DELETE FROM installations WHERE id = $1", [id]);
}
