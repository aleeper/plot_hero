import { IconButton } from "./Button";
import { Icon } from "./Icon";

export function DialogHeader({ title, titleId, closeLabel = `Close ${title.toLowerCase()}`, onClose }: {
  title: string;
  titleId: string;
  closeLabel?: string;
  onClose: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line pb-2">
      <h2 id={titleId} className="text-lg font-bold tracking-tight">{title}</h2>
      <IconButton label={closeLabel} onClick={onClose}><Icon name="close" /></IconButton>
    </div>
  );
}
