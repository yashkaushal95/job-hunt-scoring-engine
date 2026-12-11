const entityMap: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: "\"",
  apos: "'",
  nbsp: " ",
  ndash: "-",
  mdash: "-",
  rsquo: "'",
  lsquo: "'",
  rdquo: "\"",
  ldquo: "\"",
  hellip: "...",
  copy: "(c)",
  reg: "(r)"
};

export interface CleanDescription {
  clean_description_text: string;
  clean_description_sections: string[];
}

export function decodeHtmlEntities(value: string) {
  return value.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, entity: string) => {
    if (entity.startsWith("#x")) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isNaN(code) ? match : String.fromCodePoint(code);
    }
    if (entity.startsWith("#")) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isNaN(code) ? match : String.fromCodePoint(code);
    }
    return entityMap[entity.toLowerCase()] ?? match;
  });
}

export function normalizeJobDescription(raw: string): CleanDescription {
  const withoutScripts = raw
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ");
  const withStructure = withoutScripts
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/\s*(p|div|section|article|h[1-6])\s*>/gi, "\n\n")
    .replace(/<\s*(p|div|section|article|h[1-6])(?:\s[^>]*)?>/gi, "\n")
    .replace(/<\s*li(?:\s[^>]*)?>/gi, "\n- ")
    .replace(/<\/\s*li\s*>/gi, "\n")
    .replace(/<\/\s*(ul|ol)\s*>/gi, "\n")
    .replace(/<\s*(ul|ol)(?:\s[^>]*)?>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  const decoded = decodeHtmlEntities(withStructure)
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const sections = decoded
    .split(/\n{2,}/)
    .map((section) => section.trim())
    .filter(Boolean);
  return {
    clean_description_text: decoded,
    clean_description_sections: sections
  };
}
