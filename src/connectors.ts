import { NormalizedJob } from "./types";
import { normalizeJobDescription } from "./description";

export type BoardProvider = "greenhouse" | "lever" | "ashby" | "teamtailor" | "personio";

/** A public job board to read. `ats_identifier` is the board slug; Teamtailor and Personio need `job_feed_url`. */
export interface BoardSource {
  id: string;
  name: string;
  ats_type: BoardProvider;
  ats_identifier?: string;
  job_feed_url?: string;
  url: string;
  careers_url?: string;
  region?: string;
}

export interface JobFetcher {
  fetchJobs(source: BoardSource): Promise<NormalizedJob[]>;
}

function stripHtml(value: string) {
  return normalizeJobDescription(value).clean_description_text;
}

function pathSlug(value: string) {
  return value.split("?")[0].split("/").filter(Boolean).pop() || "";
}

function greenhouseEndpoint(source: BoardSource) {
  if (source.job_feed_url?.includes("boards-api.greenhouse.io")) return source.job_feed_url;
  const slug = source.ats_identifier || pathSlug(source.job_feed_url || source.url);
  return `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`;
}

function leverEndpoint(source: BoardSource) {
  if (source.job_feed_url?.includes("api.lever.co")) return source.job_feed_url;
  const slug = source.ats_identifier || pathSlug(source.job_feed_url || source.url);
  return `https://api.lever.co/v0/postings/${slug}?mode=json`;
}

function ashbyEndpoint(source: BoardSource) {
  if (source.job_feed_url?.includes("api.ashbyhq.com")) return source.job_feed_url;
  const slug = source.ats_identifier || pathSlug(source.job_feed_url || source.url);
  return `https://api.ashbyhq.com/posting-api/job-board/${slug}`;
}

function teamtailorEndpoint(source: BoardSource) {
  return source.job_feed_url;
}

function personioEndpoint(source: BoardSource) {
  return source.job_feed_url;
}

function decodeXml(value: string) {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .trim();
}

function xmlField(block: string, field: string) {
  const match = block.match(new RegExp(`<${field}[^>]*>([\\s\\S]*?)<\\/${field}>`, "i"));
  return match ? decodeXml(match[1]) : "";
}

function personioJobDescription(block: string) {
  const descriptions = Array.from(block.matchAll(/<jobDescription>[\s\S]*?<\/jobDescription>/gi))
    .map((match) => [xmlField(match[0], "name"), xmlField(match[0], "value")].filter(Boolean).join("\n"))
    .filter(Boolean);
  return descriptions.length ? descriptions.join("\n\n") : "";
}

function ashbyLocation(job: any) {
  if (job.location) return job.location;
  const address = job.address?.postalAddress ?? {};
  const parts = [address.addressLocality, address.addressRegion, address.addressCountry].filter(Boolean);
  return parts.length ? parts.join(", ") : "Unspecified";
}

function teamtailorLocation(jobPosting: any, fallback: string) {
  const locations = Array.isArray(jobPosting?.jobLocation) ? jobPosting.jobLocation : [jobPosting?.jobLocation].filter(Boolean);
  const formatted = locations
    .map((location: any) => {
      const address = location?.address ?? {};
      const parts = [address.addressLocality, address.addressRegion, address.addressCountry].filter(Boolean);
      return parts.join(", ");
    })
    .filter(Boolean);
  return formatted.length ? formatted.join("; ") : fallback;
}

export class GreenhouseFetcher implements JobFetcher {
  async fetchJobs(source: BoardSource): Promise<NormalizedJob[]> {
    const endpoint = greenhouseEndpoint(source);
    const slug = source.ats_identifier || pathSlug(source.job_feed_url || source.url);
    const response = await fetch(endpoint, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) {
      const suffix = response.status === 404 || response.status === 410 ? "board appears inactive or unavailable" : "fetch failed";
      throw new Error(`Greenhouse ${slug} returned ${response.status}: ${suffix}`);
    }
    const data = (await response.json()) as { jobs?: Array<any> };
    return (data.jobs ?? []).map((job) => ({
      company_name: source.name,
      role_title: job.title ?? "Untitled role",
      location: job.location?.name ?? "Unspecified",
      job_url: job.absolute_url ?? source.url,
      apply_url: job.absolute_url ?? source.url,
      description: stripHtml(job.content ?? ""),
      department: job.departments?.[0]?.name,
      posted_at: job.updated_at,
      source_id: source.id
    }));
  }
}

export class LeverFetcher implements JobFetcher {
  async fetchJobs(source: BoardSource): Promise<NormalizedJob[]> {
    const endpoint = leverEndpoint(source);
    const slug = source.ats_identifier || pathSlug(source.job_feed_url || source.url);
    const response = await fetch(endpoint, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) {
      const suffix = response.status === 404 || response.status === 410 ? "board appears inactive or unavailable" : "fetch failed";
      throw new Error(`Lever ${slug} returned ${response.status}: ${suffix}`);
    }
    const data = (await response.json()) as Array<any>;
    return data.map((job) => ({
      company_name: source.name,
      role_title: job.text ?? "Untitled role",
      location: job.categories?.location ?? "Unspecified",
      job_url: job.hostedUrl ?? source.url,
      apply_url: job.applyUrl ?? job.hostedUrl ?? source.url,
      description: stripHtml(`${job.descriptionPlain ?? ""} ${job.lists?.map((list: any) => `${list.text} ${list.content}`).join(" ") ?? ""}`),
      department: job.categories?.team,
      posted_at: job.createdAt ? new Date(job.createdAt).toISOString() : undefined,
      source_id: source.id
    }));
  }
}

export class AshbyFetcher implements JobFetcher {
  async fetchJobs(source: BoardSource): Promise<NormalizedJob[]> {
    const endpoint = ashbyEndpoint(source);
    const slug = source.ats_identifier || pathSlug(source.job_feed_url || source.url);
    const response = await fetch(endpoint, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) {
      const suffix = response.status === 404 || response.status === 410 ? "board appears inactive or unavailable" : "fetch failed";
      throw new Error(`Ashby ${slug} returned ${response.status}: ${suffix}`);
    }
    const data = (await response.json()) as { jobs?: Array<any> };
    return (data.jobs ?? [])
      .filter((job) => job.isListed !== false && job.jobUrl && job.title)
      .map((job) => ({
        company_name: source.name,
        role_title: job.title ?? "Untitled role",
        location: ashbyLocation(job),
        job_url: job.jobUrl,
        apply_url: job.applyUrl ?? job.jobUrl,
        description: stripHtml(job.descriptionPlain ?? job.descriptionHtml ?? ""),
        department: job.department ?? job.team,
        posted_at: job.publishedAt,
        source_id: source.id
      }));
  }
}

export class TeamtailorFetcher implements JobFetcher {
  async fetchJobs(source: BoardSource): Promise<NormalizedJob[]> {
    const endpoint = teamtailorEndpoint(source);
    if (!endpoint) {
      throw new Error("Teamtailor source is missing a confirmed jobs.json feed URL");
    }
    const response = await fetch(endpoint, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) {
      const suffix = response.status === 404 || response.status === 410 ? "feed appears inactive or unavailable" : "fetch failed";
      throw new Error(`Teamtailor feed returned ${response.status}: ${suffix}`);
    }
    const data = (await response.json()) as { items?: Array<any> };
    return (data.items ?? [])
      .filter((job) => job.url && job.title)
      .map((job) => {
        const posting = job._jobposting ?? {};
        const description = posting.description ?? job.content_html ?? job.content_text ?? job.summary ?? "";
        return {
          company_name: source.name,
          role_title: posting.title ?? job.title ?? "Untitled role",
          location: teamtailorLocation(posting, source.region || "Unspecified"),
          job_url: job.url,
          apply_url: job.url,
          description: stripHtml(description),
          posted_at: posting.datePosted ?? job.date_published ?? job.date_modified,
          source_id: source.id
        };
      });
  }
}

export class PersonioFetcher implements JobFetcher {
  async fetchJobs(source: BoardSource): Promise<NormalizedJob[]> {
    const endpoint = personioEndpoint(source);
    if (!endpoint) {
      throw new Error("Personio source is missing a confirmed XML feed URL");
    }
    const response = await fetch(endpoint, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) {
      const suffix = response.status === 404 || response.status === 410 ? "feed appears inactive or unavailable" : "fetch failed";
      throw new Error(`Personio feed returned ${response.status}: ${suffix}`);
    }
    const xml = await response.text();
    const origin = new URL(endpoint).origin;
    return Array.from(xml.matchAll(/<position>[\s\S]*?<\/position>/gi))
      .map((match) => {
        const block = match[0];
        const jobId = xmlField(block, "id");
        const title = xmlField(block, "name");
        const location = xmlField(block, "office") || source.region || "Unspecified";
        const department = xmlField(block, "department") || xmlField(block, "recruitingCategory");
        const postedAt = xmlField(block, "createdAt");
        const description =
          personioJobDescription(block) ||
          [title, department, xmlField(block, "seniority"), xmlField(block, "schedule"), xmlField(block, "employmentType")]
            .filter(Boolean)
            .join("\n");
        const jobUrl = jobId ? `${origin}/job/${jobId}?language=en` : source.careers_url || source.url;
        return {
          company_name: source.name,
          role_title: title || "Untitled role",
          location,
          job_url: jobUrl,
          apply_url: jobUrl,
          description: stripHtml(description),
          department,
          posted_at: postedAt,
          source_id: source.id
        };
      })
      .filter((job) => job.job_url && job.role_title !== "Untitled role");
  }
}

export function getFetcher(source: BoardSource): JobFetcher {
  const provider = source.ats_type;
  if (provider === "greenhouse") return new GreenhouseFetcher();
  if (provider === "lever") return new LeverFetcher();
  if (provider === "ashby") return new AshbyFetcher();
  if (provider === "teamtailor") return new TeamtailorFetcher();
  if (provider === "personio") return new PersonioFetcher();
  throw new Error(`Unsupported board provider: ${provider}`);
}
