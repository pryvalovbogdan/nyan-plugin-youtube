import { STORAGE_KEYS } from '../consts.js';
import { validateUploadFile } from '../utils/uploadValidation.js';
import { CatGridModule } from './CatGridModule.js';
import { handleCatSelection, showUploadError } from './helpers.js';
import { PopupModule } from './PopupModule.js';

export class GifUploaderModule extends PopupModule {
  init() {
    const uploaderInput = document.getElementById('gifUploader');

    if (!uploaderInput) return;

    uploaderInput.addEventListener('change', event => {
      const file = event.target.files[0];

      // Allow re-selecting the same file after a failed attempt
      event.target.value = '';

      if (!file) return;

      const error = validateUploadFile(file);

      if (error) {
        showUploadError(error);

        return;
      }

      const reader = new FileReader();

      reader.onload = async e => {
        const base64DataUrl = e.target.result;

        chrome.storage.local.set({ [STORAGE_KEYS.CUSTOM_USER_CAT]: base64DataUrl }, () => {
          if (chrome.runtime.lastError) {
            console.error('Storage failed:', chrome.runtime.lastError.message);
          }

          handleCatSelection(base64DataUrl, true);
          CatGridModule.render();
        });
      };

      reader.readAsDataURL(file);
    });
  }
}
