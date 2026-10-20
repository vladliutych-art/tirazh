import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

// Токены соцсетей храним зашифрованными (AES-256-GCM): утечка базы не раскроет ключи.

function key() {
  const k = Buffer.from(process.env.TOKEN_ENCRYPTION_KEY ?? "", "base64");
  if (k.length !== 32) throw new Error("TOKEN_ENCRYPTION_KEY должен быть 32 байта в base64");
  return k;
}

export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString("base64")).join(".");
}

export function decrypt(packed: string): string {
  const [iv, tag, data] = packed.split(".").map((p) => Buffer.from(p, "base64"));
  const decipher = createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

export async function saveAccountToken(accountId: string, token: string) {
  const { error } = await createAdminClient()
    .from("account_secrets")
    .upsert({ account_id: accountId, token_encrypted: encrypt(token), updated_at: new Date().toISOString() });
  if (error) throw error;
}

export async function getAccountToken(accountId: string): Promise<string | null> {
  const { data } = await createAdminClient()
    .from("account_secrets")
    .select("token_encrypted")
    .eq("account_id", accountId)
    .maybeSingle();
  return data ? decrypt(data.token_encrypted) : null;
}
