import { createFileInputController } from '@ui-sdk/react/file-input'

/* One file input for the page; the add tile and the empty state open it through this. */
export const filePicker = createFileInputController()
export const NO_FILES: File[] = []
export const ACCEPT = ['image/*', '.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif', '.avif', '.gif', '.bmp']
