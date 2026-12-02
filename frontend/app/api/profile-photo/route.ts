import { mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { connection } from "next/server";

/**
 * Super Admin profile photo. The file lives in public/sa-profile as "profile.<ext>".
 * One photo only: a new upload replaces the old one. The browser never sends a path, so nothing outside that folder is reachable.
 * GET also serves the bytes, so the photo shows even when public files added after the build are not served.
 */
const DIR = path.join(process.cwd(), "public", "sa-profile");
const MAX_BYTES = 2 * 1024 * 1024;
const TYPES: Record<string, { ext: string; mime: string }> = {
  "image/png": { ext: "png", mime: "image/png" },
  "image/jpeg": { ext: "jpg", mime: "image/jpeg" },
  "image/webp": { ext: "webp", mime: "image/webp" },
};
const MIME_BY_EXT: Record<string, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };

/** Check the real file header, not only the type the browser claims. */
function matchesType(bytes: Uint8Array, mime: string): boolean {
  const at = (i: number, ...v: number[]) => v.every((b, k) => bytes[i + k] === b);
  if (mime === "image/png") return at(0, 0x89, 0x50, 0x4e, 0x47);
  if (mime === "image/jpeg") return at(0, 0xff, 0xd8, 0xff);
  if (mime === "image/webp") return at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50);
  return false;
}

async function existing(): Promise<string[]> {
  try {
    return (await readdir(DIR)).filter((f) => /^profile\.(png|jpg|webp)$/.test(f));
  } catch {
    return [];
  }
}

export async function GET() {
  await connection();
  const [file] = await existing();
  if (!file) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  const data = await readFile(path.join(DIR, file));
  return new Response(new Uint8Array(data), {
    headers: { "Content-Type": MIME_BY_EXT[file.split(".")[1]], "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const file = form?.get("photo");
  if (!(file instanceof File)) return Response.json({ error: "No photo sent." }, { status: 400 });
  const type = TYPES[file.type];
  if (!type) return Response.json({ error: "Use a PNG, JPG or WebP image." }, { status: 415 });
  if (file.size > MAX_BYTES) return Response.json({ error: "The photo is larger than 2 MB." }, { status: 413 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!matchesType(bytes, type.mime)) return Response.json({ error: "The file is not a valid image." }, { status: 415 });

  await mkdir(DIR, { recursive: true });
  await Promise.all((await existing()).map((f) => unlink(path.join(DIR, f))));
  await writeFile(path.join(DIR, `profile.${type.ext}`), bytes);
  return Response.json({ ok: true });
}

export async function DELETE() {
  await Promise.all((await existing()).map((f) => unlink(path.join(DIR, f))));
  return Response.json({ ok: true });
}
