/**
 * SAMPLE data for Settings > STT and Settings > TTS, kept in memory. There is no speech to text or text to speech backend yet.
 *
 * It follows the same rules as the real LLM server, so the screens behave the way they will later:
 * - A provider has one key. Its models each have a URL. A provider can be on only while it has a key.
 * - Removing the key switches the provider off. Deleting a provider deletes its models.
 * - Add and Edit "check" the models. To let you see every state of the form without a server, the sample check is simple:
 *     a key containing the word "bad" is rejected (nothing is saved),
 *     a model code containing the word "invalid" is not found (that model is skipped, the others are saved),
 *     a key shorter than 8 characters or with spaces is refused.
 *   The real check will ask each URL for its own model list.
 * - Nothing is stored anywhere. A reload brings the sample data back. The sample URLs end in .example and are not real.
 *
 * The seed comes from the model lists in the Agent Studio sample data (app/mockup-data/agent-studio.ts).
 */

import { STT_MODELS, TTS_MODELS } from "@/app/mockup-data/agent-studio";
import type { ModelOption } from "@/app/components/agent-studio/types";
import type { SettingsKind } from "@/app/components/settings/provider-kinds";
import type {
  DeleteImpact,
  DeleteResult,
  KeyCheck,
  LlmModelRow,
  LlmProvider,
  ProviderSettingsApi,
  SetupInput,
  SetupResult,
} from "@/app/components/settings/llm-providers-api";

interface Store {
  providers: LlmProvider[];
  models: LlmModelRow[];
}

const wait = (ms = 350) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const iso = (minutesAgo = 0) => new Date(Date.now() - minutesAgo * 60_000).toISOString();
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
let counter = 0;
const newId = (prefix: string) => `${prefix}-${++counter}`;

const urlFor = (vendor: string) => `https://api.${slug(vendor)}.example/v1`;

function seed(kind: SettingsKind, options: ModelOption[]): Store {
  const providers: LlmProvider[] = [];
  const models: LlmModelRow[] = [];
  for (const option of options) {
    let provider = providers.find((p) => p.display_name === option.vendor);
    if (!provider) {
      provider = {
        id: `sample-${kind}-${slug(option.vendor)}`,
        provider_code: slug(option.vendor),
        display_name: option.vendor,
        description: null,
        is_active: true,
        sort_order: providers.length * 10,
        model_urls: [],
        has_credential: true,
        credential_name: null,
        key_status: "valid",
        last_validated_at: iso(60 * 24),
        credit_available_status: "available",
        credit_status_checked_at: iso(60 * 24),
        token_limit: null,
        created_at: iso(60 * 24 * 7),
        updated_at: iso(60 * 24),
      };
      providers.push(provider);
    }
    const url = urlFor(option.vendor);
    if (!provider.model_urls.includes(url)) provider.model_urls = [...provider.model_urls, url];
    models.push({
      id: `sample-${kind}-model-${option.id}`,
      provider_id: provider.id,
      provider_code: provider.provider_code,
      model_code: option.id,
      display_name: option.name,
      description: option.summary,
      api_base_url: url,
      is_active: true,
      is_deprecated: false,
    });
  }
  return { providers, models };
}

const stores: Record<SettingsKind, Store | null> = { llm: null, stt: null, tts: null };

function storeOf(kind: SettingsKind): Store {
  if (!stores[kind]) stores[kind] = seed(kind, kind === "stt" ? STT_MODELS : TTS_MODELS);
  return stores[kind] as Store;
}

/** Put the sample data back as it was at the start. For tests. */
export function resetSampleStores(): void {
  stores.stt = null;
  stores.tts = null;
}

const fail = (message: string): never => {
  throw new Error(message);
};

/** The sample "server" for speech to text or text to speech. Same shape as the real one (ProviderSettingsApi). */
export function createSampleApi(kind: Exclude<SettingsKind, "llm">): ProviderSettingsApi {
  const store = () => storeOf(kind);

  const refreshUrls = (providerId: string) => {
    const s = store();
    const urls = [...new Set(s.models.filter((m) => m.provider_id === providerId).map((m) => m.api_base_url))];
    s.providers = s.providers.map((p) => (p.id === providerId ? { ...p, model_urls: urls, updated_at: iso() } : p));
  };
  const find = (id: string): LlmProvider => store().providers.find((p) => p.id === id) ?? fail("Provider not found");
  const replace = (next: LlmProvider): LlmProvider => {
    const s = store();
    s.providers = s.providers.map((p) => (p.id === next.id ? next : p));
    return next;
  };

  return {
    async listProviders() {
      await wait(200);
      return [...store().providers].sort((a, b) => a.sort_order - b.sort_order);
    },

    async countModels() {
      const counts: Record<string, number> = {};
      for (const m of store().models) counts[m.provider_id] = (counts[m.provider_id] ?? 0) + 1;
      return counts;
    },

    async listModels(providerId) {
      await wait(150);
      return store().models.filter((m) => m.provider_id === providerId);
    },

    async setStatus(id, isActive) {
      await wait();
      const provider = find(id);
      if (isActive && !provider.has_credential) fail("Add an API key first. A provider can only be switched on while it has a key");
      return replace({ ...provider, is_active: isActive, updated_at: iso() });
    },

    async removeKey(id) {
      await wait();
      const provider = find(id);
      return replace({ ...provider, has_credential: false, credential_name: null, key_status: "unchecked", last_validated_at: null, is_active: false, updated_at: iso() });
    },

    async checkKey(id): Promise<KeyCheck> {
      await wait(600);
      const provider = find(id);
      if (!provider.has_credential) fail("This provider has no API key");
      if (!store().models.some((m) => m.provider_id === id)) fail("Add a model first. The key is checked at a model's API URL");
      const next = replace({ ...provider, key_status: "valid", last_validated_at: iso(), credit_available_status: "available", credit_status_checked_at: iso() });
      return {
        valid: true,
        detail: "The provider accepted the key",
        key_status: next.key_status,
        last_validated_at: next.last_validated_at,
        credit_available_status: next.credit_available_status,
        credit_status_checked_at: next.credit_status_checked_at,
      };
    },

    async setup(input: SetupInput): Promise<SetupResult> {
      await wait(700);
      const s = store();
      const key = input.api_key?.trim() || null;
      if (key && (key.length < 8 || /\s/.test(key))) fail("The API key looks invalid");

      const creating = !!input.provider;
      let provider: LlmProvider | undefined = creating ? undefined : find(input.provider_id as string);
      if (creating) {
        if (!input.models.length) fail("Add at least one model: its URL is used to check the key");
        if (!key) fail("Add an API key. A provider needs one so its models can be checked");
        if (s.providers.some((p) => p.provider_code === input.provider?.provider_code)) fail("A provider with this code already exists. To add models to it, use Edit on its row");
      } else if (!key && !provider?.has_credential) {
        fail("Add an API key. A provider needs one so its models can be checked");
      }

      const pairs = input.models.map((m) => `${m.model_code}\n${m.api_base_url}`);
      if (new Set(pairs).size !== pairs.length) fail("The same model can appear once for each URL");

      // The sample check: a key with "bad" in it is rejected, and nothing is saved.
      if (key?.toLowerCase().includes("bad")) {
        const detail = "The provider rejected the key. It may be wrong or revoked";
        return {
          saved: false,
          detail,
          provider: provider ?? null,
          models: provider ? s.models.filter((m) => m.provider_id === provider?.id) : [],
          saved_model_codes: [],
          rejected: input.models.map((m) => ({ model_code: m.model_code, reason: `Not checked: ${detail}` })),
        };
      }

      const savedCodes: string[] = [];
      const rejected: { model_code: string; reason: string }[] = [];

      if (creating && input.provider) {
        provider = {
          id: newId(`sample-${kind}`),
          provider_code: input.provider.provider_code,
          display_name: input.provider.display_name,
          description: input.provider.description ?? null,
          is_active: true,
          sort_order: (s.providers.at(-1)?.sort_order ?? 0) + 10,
          model_urls: [],
          has_credential: true,
          credential_name: input.credential_name?.trim() || null,
          key_status: "valid",
          last_validated_at: iso(),
          credit_available_status: "available",
          credit_status_checked_at: iso(),
          token_limit: null,
          created_at: iso(),
          updated_at: iso(),
        };
        s.providers = [...s.providers, provider];
      } else if (provider) {
        let next = { ...provider, updated_at: iso() };
        if (input.provider_edit?.display_name) next = { ...next, display_name: input.provider_edit.display_name };
        if (key) {
          next = { ...next, has_credential: true, credential_name: input.credential_name?.trim() || next.credential_name, key_status: "valid", last_validated_at: iso(), credit_available_status: "available", credit_status_checked_at: iso(), is_active: provider.has_credential ? next.is_active : true };
        }
        provider = replace(next);
      }
      const owner = provider as LlmProvider;

      for (const m of input.models) {
        const existing = m.model_id ? s.models.find((row) => row.id === m.model_id) : undefined;
        const sameAsBefore = existing && existing.model_code === m.model_code && existing.api_base_url === m.api_base_url;
        // The sample check: a code with "invalid" in it is not on its URL's list. A model left as it was is not checked again.
        if (!sameAsBefore && m.model_code.toLowerCase().includes("invalid")) {
          rejected.push({ model_code: m.model_code, reason: `${m.api_base_url.replace(/^https:\/\//, "")} does not list a model with this code` });
          continue;
        }
        if (existing) {
          s.models = s.models.map((row) =>
            row.id === existing.id ? { ...row, model_code: m.model_code, display_name: m.display_name, api_base_url: m.api_base_url, is_active: m.is_active ?? row.is_active } : row
          );
          if (!sameAsBefore || existing.display_name !== m.display_name || (m.is_active !== undefined && m.is_active !== existing.is_active)) savedCodes.push(m.model_code);
        } else {
          if (s.models.some((row) => row.provider_id === owner.id && row.model_code === m.model_code && row.api_base_url === m.api_base_url)) {
            rejected.push({ model_code: m.model_code, reason: "This provider already has this model at this URL" });
            continue;
          }
          s.models = [
            ...s.models,
            {
              id: newId(`sample-${kind}-model`),
              provider_id: owner.id,
              provider_code: owner.provider_code,
              model_code: m.model_code,
              display_name: m.display_name,
              description: m.description ?? null,
              api_base_url: m.api_base_url,
              is_active: m.is_active ?? true,
              is_deprecated: false,
            },
          ];
          savedCodes.push(m.model_code);
        }
      }
      refreshUrls(owner.id);

      const detail = savedCodes.length || rejected.length ? `${savedCodes.length} saved${rejected.length ? `, ${rejected.length} not saved` : ""}` : "Saved";
      return {
        saved: true,
        detail,
        provider: find(owner.id),
        models: s.models.filter((m) => m.provider_id === owner.id),
        saved_model_codes: savedCodes,
        rejected,
      };
    },

    async deleteImpact(id): Promise<DeleteImpact> {
      await wait(250);
      const provider = find(id);
      const models = store().models.filter((m) => m.provider_id === id);
      // The sample has no tenant allocations, so nobody loses access.
      return {
        provider_id: id,
        provider_code: provider.provider_code,
        display_name: provider.display_name,
        has_credential: provider.has_credential,
        model_count: models.length,
        model_codes: models.map((m) => m.model_code).sort(),
        allocation_count: 0,
        tenants: [],
      };
    },

    async deleteProvider(id, confirmName): Promise<DeleteResult> {
      await wait(500);
      const provider = find(id);
      if (confirmName.trim() !== provider.display_name) fail("Type the provider's name exactly to confirm the delete");
      const s = store();
      const gone = s.models.filter((m) => m.provider_id === id).length;
      s.models = s.models.filter((m) => m.provider_id !== id);
      s.providers = s.providers.filter((p) => p.id !== id);
      return { provider_code: provider.provider_code, models_deleted: gone, allocations_deleted: 0, tenants_affected: 0 };
    },
  };
}
