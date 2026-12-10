const uploadForm = document.getElementById('upload-form');
const fileInput = document.getElementById('files');
const statusMessage = document.getElementById('status');
const press = document.querySelector('.press');

const qualityInput = document.getElementById('quality');
const qualityValue = document.getElementById('quality-value');

const results = document.getElementById('results');

const scream = new Audio('/sounds/scream.mp3');
const crunch = new Audio('/sounds/crunch.mp3');

let compressionTimer;
let pendingFiles = [];

qualityInput.addEventListener('input', () => {
    qualityValue.textContent = qualityInput.value + '%';
});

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

function formatSize(bytes) {
    if (bytes >= 1024 * 1024) {
        return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
    }
    if (bytes >= 1024) {
        return (bytes / 1024).toFixed(2) + ' KB';
    }
    return bytes + ' B';
}

function displayResults(files) {

    pendingFiles.push(...files);
    for (const file of files) {
        setTimeout(() => {
            removeFile(file.downloadUrl);
        }, 5 * 60 * 1000);
    }
    renderResults();
}


function removeFile(downloadUrl) {

    pendingFiles = pendingFiles.filter(file =>
        file.downloadUrl !== downloadUrl
    );

    renderResults();
}


function renderResults() {

    results.replaceChildren();

    if (pendingFiles.length === 0) {
        return;
    }

    const heading = document.createElement('h2');
    heading.textContent = 'Your optimized files';
    results.appendChild(heading);

    if (pendingFiles.length > 1) {

        const downloadAll = document.createElement('a');

        downloadAll.className = 'download-all-button';

        const ids = pendingFiles.map(file =>
            file.downloadUrl.split('/').pop()
        );

        downloadAll.href =
            '/download-all?ids=' +
            encodeURIComponent(ids.join(','));

        downloadAll.textContent = 'Download All as ZIP';

        downloadAll.addEventListener('click', () => {

            const downloadedFiles = pendingFiles.map(file =>
                file.downloadUrl
            );

            setTimeout(() => {

                pendingFiles = pendingFiles.filter(file =>
                    !downloadedFiles.includes(file.downloadUrl)
                );

                renderResults();

            }, 500);
        });

        results.appendChild(downloadAll);
    }

    for (const file of pendingFiles) {

        const card = document.createElement('div');
        card.className = 'result-card';

        const fileName = document.createElement('h3');
        fileName.textContent = file.name;

        const original = document.createElement('p');
        original.textContent =
            'Original size: ' + formatSize(file.originalSize);

        const compressed = document.createElement('p');
        compressed.textContent =
            'Compressed size: ' + formatSize(file.compressedSize);

        const savings = document.createElement('p');
        savings.className = 'saved-percentage';
        savings.textContent = file.savedPercentage + '% saved';

        const progress = document.createElement('div');
        progress.className = 'compression-bar';

        const progressFill = document.createElement('div');
        progressFill.className = 'compression-fill';

        progressFill.style.width =
            (100 - Number(file.savedPercentage)) + '%';

        progress.appendChild(progressFill);

        const download = document.createElement('a');
        download.className = 'download-button';
        download.href = file.downloadUrl;
        download.textContent = 'Download compressed file';

        download.addEventListener('click', () => {

            setTimeout(() => {

                removeFile(file.downloadUrl);

            }, 500);
        });

        const expiry = document.createElement('p');
        expiry.className = 'download-note';
        expiry.textContent =
            'Files expire 5 minutes after compression.';

        card.appendChild(fileName);
        card.appendChild(original);
        card.appendChild(compressed);
        card.appendChild(savings);
        card.appendChild(progress);
        card.appendChild(download);
        card.appendChild(expiry);

        results.appendChild(card);
    }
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

    formData.append('quality', qualityInput.value);
    statusMessage.textContent = 'Compressing files...';
    startCompression();
    const submitButton = uploadForm.querySelector('button');

    submitButton.disabled = true;
    fileInput.disabled = true;
    qualityInput.disabled = true;

    try {
        const response = await fetch('/upload', {
            method: 'POST',
            body: formData
        });
        const result = await response.json();
        if (!response.ok) {
            throw new Error(result.error || 'Upload failed.');
        }
        statusMessage.textContent = result.message;
        displayResults(result.files);
        fileInput.value = '';
    } catch (error) {
        resetCompression();
        statusMessage.textContent =
            'Upload failed: ' + error.message;
    } finally {
        submitButton.disabled = false;
        fileInput.disabled = false;
        qualityInput.disabled = false;
    }
});