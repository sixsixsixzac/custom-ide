export interface GitStatusResult {
  current: string;
  tracking: string | null;
  ahead: number;
  behind: number;
  files: GitFile[];
}

export interface GitFile {
  path: string;
  index: string;
  working_tree: string;
}

export interface GitBranch {
  name: string;
  current: boolean;
  remote: string | null;
}

export interface GitCommit {
  hash: string;
  message: string;
  author: string;
  date: string;
}
