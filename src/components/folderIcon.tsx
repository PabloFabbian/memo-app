import type { SVGProps } from 'react';
import { IconBriefcase, IconCalendar, IconChat, IconFolder, IconLink, IconMusic, IconQuote, IconShare, IconTarget } from './icons';

const MAP: Record<string, (p: SVGProps<SVGSVGElement>) => React.JSX.Element> = {
  psicologa: IconChat,
  objetivos: IconTarget,
  frases: IconQuote,
  musica: IconMusic,
  eventos: IconCalendar,
  links: IconLink,
  medico: IconBriefcase,
  redes: IconShare,
};

export function FolderIcon({ folderKey, ...rest }: { folderKey: string | null } & SVGProps<SVGSVGElement>) {
  const Icon = (folderKey && MAP[folderKey.split('.')[0]]) || IconFolder;
  return <Icon {...rest} />;
}
