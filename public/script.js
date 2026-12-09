const uploadForm = document.getElementById('upload-form');
const fileInput = document.getElementById('files');
const statusMessage = document.getElementById('status');
const press = document.querySelector('.press');
const scream = new Audio('/sounds/scream.mp3');
const crunch = new Audio('/sounds/crunch.mp3');

let compressionTimer;

function startCompression() {
    clearTimeout(compressionTimer);

    press.classList.add('compressing');

    crunch.pause();
    crunch.currentTime = 0;

    scream.currentTime = 0;
    scream.play().catch(console.error);

    compressionTimer = setTimeout(() => {
        scream.pause();
        scream.currentTime = 0;

        crunch.currentTime = 0;
        crunch.play().catch(console.error);

        compressionTimer = setTimeout(() => {
            press.classList.remove('compressing');
        }, 500);

    }, 1500);
}

function resetCompression() {
    clearTimeout(compressionTimer);

    press.classList.remove('compressing');

    scream.pause();
    scream.currentTime = 0;

    crunch.pause();
    crunch.currentTime = 0;
}


fileInput.addEventListener('change', () => {
    resetCompression();

    const files = fileInput.files;

    if (files.length === 0) {
        statusMessage.textContent = 'No files selected.';
        return;
    }

    const names = [];

    for (let i = 0; i < files.length; i++) {
        names.push(files[i].name);
    }

    statusMessage.textContent =
        files.length + ' file(s) selected: ' + names.join(', ');
});

uploadForm.addEventListener('submit', async (event) => {
    event.preventDefault();

    if (fileInput.files.length === 0) {
        statusMessage.textContent = 'Please select at least one file.';
        return;
    }

    const formData = new FormData();

    for (let i = 0; i < fileInput.files.length; i++) {
        formData.append('files', fileInput.files[i]);
    }

    statusMessage.textContent = 'Uploading files...';

    startCompression();

    try {
        const response = await fetch('/upload', {
            method: 'POST',
            body: formData
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.error || 'Upload failed.');
        }

        const names = result.files.map((file) => file.name);

        statusMessage.textContent =
            result.message + ' Files: ' + names.join(', ');

        fileInput.value = '';

    } catch (error) {
        resetCompression();

        statusMessage.textContent =
            'Upload failed: ' + error.message;
    }
});