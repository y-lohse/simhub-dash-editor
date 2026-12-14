import { useState, type ChangeEvent, type DragEvent } from 'react';
import { droppedFiles, type PickedFile } from './dropped-files';

interface Props {
  onOpen: (files: Promise<PickedFile[]>) => void;
}

/** File pickers for a `.simhubdash` or a dashboard folder, and a drop zone for either. */
export function OpenDashboard({ onOpen }: Props) {
  const [dragging, setDragging] = useState(false);

  const openInput = (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    // Reset so that choosing the same file again still fires a change.
    event.target.value = '';
    if (files.length === 0) return;
    onOpen(
      Promise.resolve(files.map((file) => ({ path: file.webkitRelativePath || file.name, file }))),
    );
  };

  const drop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    onOpen(droppedFiles(event.dataTransfer));
  };

  return (
    <section
      aria-label="Open a dashboard"
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => {
        setDragging(false);
      }}
      onDrop={drop}
      style={{
        border: `2px dashed ${dragging ? 'black' : 'gray'}`,
        padding: '0.5rem',
        marginBottom: '1rem',
      }}
    >
      <label>
        Open a .simhubdash file: <input type="file" accept=".simhubdash" onChange={openInput} />
      </label>{' '}
      <label>
        Open a dashboard folder:{' '}
        <input
          type="file"
          ref={(input) => {
            if (input !== null) input.webkitdirectory = true;
          }}
          onChange={openInput}
        />
      </label>
      <p style={{ margin: '0.5rem 0 0' }}>
        …or drop a .simhubdash file or a dashboard folder here.
      </p>
    </section>
  );
}
