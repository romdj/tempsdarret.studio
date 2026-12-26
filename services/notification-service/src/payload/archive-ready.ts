export const archiveReadyTemplate = {
  subject: 'Your ZIP for {{eventName}} is ready',
  text: 'Hi {{clientName}},\n\nYour ZIP for {{eventName}} is ready ({{archiveSize}}). It expires on {{formatDate expirationDate}}.\n\nDownload ZIP: {{galleryUrl}}',
  html: `<p>Hi {{clientName}},</p>
    <p>Your ZIP for <strong>{{eventName}}</strong> is ready ({{archiveSize}}).
    It expires on {{formatDate expirationDate}}.</p>
    <p><a href="{{galleryUrl}}" style="padding:12px 20px;background:#222;color:white">Download ZIP</a></p>`
};
