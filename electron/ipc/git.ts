import { ipcMain } from 'electron';
import simpleGit, { SimpleGit, SimpleGitOptions } from 'simple-git';
import * as path from 'path';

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

const gitInstances = new Map<string, SimpleGit>();

function getGitInstance(repoPath: string): SimpleGit {
  if (!gitInstances.has(repoPath)) {
    const options: SimpleGitOptions = {
      baseDir: repoPath,
      binary: 'git',
      maxConcurrentProcesses: 1,
      timeout: {
        block: 30000,
      },
      config: [],
      trimmed: false,
    };
    gitInstances.set(repoPath, simpleGit(options));
  }
  return gitInstances.get(repoPath)!;
}

async function isGitRepository(repoPath: string): Promise<boolean> {
  try {
    const git = getGitInstance(repoPath);
    await git.status();
    return true;
  } catch {
    return false;
  }
}

async function getGitStatus(repoPath: string): Promise<GitStatusResult> {
  const git = getGitInstance(repoPath);
  const status = await git.status();
  
  return {
    current: status.current || 'HEAD',
    tracking: status.tracking || null,
    ahead: status.ahead || 0,
    behind: status.behind || 0,
    files: status.files.map((file: any) => ({
      path: file.path,
      index: file.index,
      working_tree: file.working_tree,
    })),
  };
}

async function getGitBranches(repoPath: string): Promise<GitBranch[]> {
  const git = getGitInstance(repoPath);
  const branches = await git.branch();
  
  return [
    ...branches.all.map((branch: string) => ({
      name: branch,
      current: branch === branches.current,
      remote: null,
    })),
  ];
}

async function getGitCommits(repoPath: string, limit: number = 10): Promise<GitCommit[]> {
  const git = getGitInstance(repoPath);
  const log = await git.log({ maxCount: limit });
  
  return log.all.map((commit: any) => ({
    hash: commit.hash.substring(0, 8),
    message: commit.message,
    author: commit.author_name,
    date: commit.date,
  }));
}

async function stageFiles(repoPath: string, files: string[]): Promise<void> {
  const git = getGitInstance(repoPath);
  if (files.length === 0) {
    await git.add('.');
  } else {
    await git.add(files);
  }
}

async function unstageFiles(repoPath: string, files: string[]): Promise<void> {
  const git = getGitInstance(repoPath);
  await git.reset(files);
}

async function commitChanges(repoPath: string, message: string): Promise<void> {
  const git = getGitInstance(repoPath);
  await git.commit(message);
}

async function pushChanges(repoPath: string, remote: string = 'origin', branch?: string): Promise<void> {
  const git = getGitInstance(repoPath);
  if (branch) {
    await git.push(remote, branch);
  } else {
    await git.push();
  }
}

async function pullChanges(repoPath: string, remote: string = 'origin', branch?: string): Promise<void> {
  const git = getGitInstance(repoPath);
  if (branch) {
    await git.pull(remote, branch);
  } else {
    await git.pull();
  }
}

async function checkoutBranch(repoPath: string, branch: string): Promise<void> {
  const git = getGitInstance(repoPath);
  await git.checkout(branch);
}

async function createBranch(repoPath: string, branch: string, checkout: boolean = true): Promise<void> {
  const git = getGitInstance(repoPath);
  if (checkout) {
    await git.checkoutLocalBranch(branch);
  } else {
    await git.branch([branch]);
  }
}

async function discardChanges(repoPath: string, files: string[]): Promise<void> {
  const git = getGitInstance(repoPath);
  await git.checkout(files);
}

export function registerGitHandlers(): void {
  ipcMain.handle('git:isRepo', async (_event, repoPath: string) => {
    return isGitRepository(repoPath);
  });

  ipcMain.handle('git:status', async (_event, repoPath: string) => {
    return getGitStatus(repoPath);
  });

  ipcMain.handle('git:branches', async (_event, repoPath: string) => {
    return getGitBranches(repoPath);
  });

  ipcMain.handle('git:commits', async (_event, repoPath: string, limit?: number) => {
    return getGitCommits(repoPath, limit);
  });

  ipcMain.handle('git:stage', async (_event, repoPath: string, files: string[]) => {
    await stageFiles(repoPath, files);
    return true;
  });

  ipcMain.handle('git:unstage', async (_event, repoPath: string, files: string[]) => {
    await unstageFiles(repoPath, files);
    return true;
  });

  ipcMain.handle('git:commit', async (_event, repoPath: string, message: string) => {
    await commitChanges(repoPath, message);
    return true;
  });

  ipcMain.handle('git:push', async (_event, repoPath: string, remote?: string, branch?: string) => {
    await pushChanges(repoPath, remote, branch);
    return true;
  });

  ipcMain.handle('git:pull', async (_event, repoPath: string, remote?: string, branch?: string) => {
    await pullChanges(repoPath, remote, branch);
    return true;
  });

  ipcMain.handle('git:checkout', async (_event, repoPath: string, branch: string) => {
    await checkoutBranch(repoPath, branch);
    return true;
  });

  ipcMain.handle('git:createBranch', async (_event, repoPath: string, branch: string, checkout?: boolean) => {
    await createBranch(repoPath, branch, checkout);
    return true;
  });

  ipcMain.handle('git:discard', async (_event, repoPath: string, files: string[]) => {
    await discardChanges(repoPath, files);
    return true;
  });
}
