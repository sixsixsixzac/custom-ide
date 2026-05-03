export interface ProjectContextInput {
  rootPath: string | null;
  rootName: string;
  fileIndex: string[];
  activeFile?: { path: string; name: string; language: string } | null;
}

const FILE_LIST_MAX = 200;

export function buildProjectSystemPrompt(ctx: ProjectContextInput): string | null {
  if (!ctx.rootPath) return null;

  const lines: string[] = [];
  lines.push('<project>');
  lines.push(`root_path: ${ctx.rootPath}`);
  lines.push(`root_name: ${ctx.rootName}`);

  if (ctx.activeFile) {
    lines.push(
      `active_file: ${ctx.activeFile.path} (${ctx.activeFile.language || 'plain'})`,
    );
  }

  if (ctx.fileIndex.length > 0) {
    const total = ctx.fileIndex.length;
    const sample = ctx.fileIndex.slice(0, FILE_LIST_MAX);
    const note =
      total > FILE_LIST_MAX
        ? ` (showing first ${FILE_LIST_MAX} of ${total})`
        : ` (${total} files)`;
    lines.push(`files${note}:`);
    for (const p of sample) lines.push(`- ${p}`);
  }

  lines.push('</project>');
  lines.push(
    'You are working inside this project. Use the file index above to locate relevant files yourself instead of asking the user for paths. The user can also attach file contents by typing @<path> in their message.',
  );

  return lines.join('\n');
}
