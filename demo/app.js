const form = document.querySelector('#job-form');
const generator = document.querySelector('#generator');
const description = document.querySelector('#description');

/**
 * @description Collects the filled-in fields as the job information. The generator accepts
 * any shape, so the field names here are this page's own choice.
 * @returns {Record<string, string>} The non-empty fields.
 */
function readJobInfo() {
  const info = {};

  for (const [name, value] of new FormData(form)) {
    const text = String(value).trim();
    if (text) info[name] = text;
  }

  return info;
}

/**
 * @description Gives the generator the latest job information. With nothing filled in, its
 * button disables itself.
 * @returns {void}
 */
function updateJobInfo() {
  generator.info = readJobInfo();
}

/**
 * @description Puts the advert the user chose to insert into the description box.
 * @param {CustomEvent<{ html: string }>} event Fired by the generator when Insert is pressed.
 * @returns {void}
 */
function showAdvert(event) {
  // The generator only ever emits h2, h3, p, ul, ol, li, strong and em, with no attributes.
  description.innerHTML = event.detail.html;
}

form.addEventListener('input', updateJobInfo);
generator.addEventListener('advertInserted', showAdvert);
updateJobInfo();
