import {
  faJs,
  faHtml5,
  faCss3Alt,
  faReact,
} from '@fortawesome/free-brands-svg-icons';
import {
  faFileCode,
  faFileLines,
} from '@fortawesome/free-solid-svg-icons';

export function getFileIconData(filename: string) {
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  
  const iconMap: Record<string, { icon: any; color: string }> = {
    ts: { icon: faFileCode, color: 'text-blue-500' },
    tsx: { icon: faReact, color: 'text-blue-400' },
    js: { icon: faJs, color: 'text-yellow-400' },
    jsx: { icon: faReact, color: 'text-blue-400' },
    json: { icon: faFileCode, color: 'text-yellow-400' },
    md: { icon: faFileLines, color: 'text-gray-400' },
    css: { icon: faCss3Alt, color: 'text-blue-500' },
    scss: { icon: faCss3Alt, color: 'text-pink-400' },
    html: { icon: faHtml5, color: 'text-orange-500' },
  };

  return iconMap[ext];
}
