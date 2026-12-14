/**
 * Adapter ghi/đọc file sao lưu — NƠI DUY NHẤT đụng tới việc lưu file ra ngoài app.
 * Bản web: dùng bảng chia sẻ của hệ điều hành nếu có (iPhone/Android), nếu không thì tải xuống.
 * Task Android: gọi setFileAdapter({ saveTextFile, pickTextFile }) với bản dùng plugin Capacitor
 * (Filesystem + Share) là xong, không phải sửa phần còn lại của app.
 *
 * Hợp đồng:
 *   saveTextFile({ filename, text, mime }) -> Promise<{ saved: boolean, method: string }>
 *       saved=false khi người dùng hủy (không tính là đã sao lưu); ném lỗi khi ghi thất bại.
 *   pickTextFile() -> Promise<{ name, text } | null>   (null khi người dùng hủy)
 */

async function webSaveTextFile({ filename, text, mime = 'application/json' }) {
  const file = new File([text], filename, { type: mime });
  const nav = globalThis.navigator;
  if (nav?.canShare && nav?.share && nav.canShare({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: filename });
      return { saved: true, method: 'share' };
    } catch (err) {
      if (err && err.name === 'AbortError') return { saved: false, method: 'share' };
      // lỗi khác: thử tải xuống bình thường
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
  return { saved: true, method: 'download' };
}

function webPickTextFile() {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.style.display = 'none';
    let settled = false;
    const done = (fn, value) => {
      if (settled) return;
      settled = true;
      input.remove();
      fn(value);
    };
    input.addEventListener('change', async () => {
      const file = input.files && input.files[0];
      if (!file) return done(resolve, null);
      try {
        done(resolve, { name: file.name, text: await file.text() });
      } catch (err) {
        done(reject, err);
      }
    });
    input.addEventListener('cancel', () => done(resolve, null));
    document.body.appendChild(input);
    input.click();
  });
}

let adapter = { saveTextFile: webSaveTextFile, pickTextFile: webPickTextFile };

export function getFileAdapter() {
  return adapter;
}

export function setFileAdapter(next) {
  if (!next || typeof next.saveTextFile !== 'function' || typeof next.pickTextFile !== 'function') {
    throw new TypeError('Adapter cần saveTextFile và pickTextFile');
  }
  adapter = next;
}
