import { useRef, useState } from 'react';
import { Download, X } from 'lucide-react';
export default function DownloadAll({ enabled }: { enabled: boolean }) {
  const [progress, show] = useState(''),
    [error, fail] = useState('');
  const controller = useRef<AbortController | null>(null);
  async function download() {
    if (controller.current) return;
    const task = new AbortController();
    controller.current = task;
    show('Preparing ZIP…');
    fail('');
    try {
      const { createArchive } = await import('./archive');
      const blob = await createArchive(task.signal, (done, total) =>
        show('Preparing ZIP · ' + done + ' / ' + total),
      );
      if (task.signal.aborted) return;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'Super-Metal-Mons-Gen-3.zip';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 120000);
    } catch (e) {
      if (!task.signal.aborted) fail('ZIP failed. ' + (e as Error).message);
    } finally {
      show('');
      controller.current = null;
    }
  }
  return (
    <>
      <button
        className="export"
        title="Download all enabled pieces · PNGs and 111k JSON"
        aria-label="Download all"
        disabled={!enabled || !!progress}
        onClick={download}
      >
        <Download size={20} />
      </button>
      {(progress || error) && (
        <div className="export-status" role="status">
          <span>{progress || error}</span>
          {error && (
            <button className="linkbtn" onClick={download}>
              Retry
            </button>
          )}
          <button
            className="flat"
            aria-label={progress ? 'Cancel download' : 'Dismiss error'}
            onClick={() => {
              controller.current?.abort();
              fail('');
            }}
          >
            <X size={18} />
          </button>
        </div>
      )}
    </>
  );
}
