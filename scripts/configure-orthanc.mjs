import fs from 'node:fs';
import JSON5 from 'json5';

const file = 'C:/Program Files/Orthanc Server/Configuration/orthanc.json';
const config = JSON5.parse(fs.readFileSync(file, 'utf8'));
config.Name = 'TeapCare_PACS';
config.StorageDirectory = 'C:/TeapCareTools/orthanc-storage';
config.IndexDirectory = 'C:/TeapCareTools/orthanc-index';
config.StorageCompression = true;
config.HttpPort = 8042;
config.DicomPort = 4242;
config.DicomAet = 'TEAPCARE_PACS';
config.RemoteAccessAllowed = false;
config.AuthenticationEnabled = true;
if (!process.env.ORTHANC_PASSWORD || process.env.ORTHANC_PASSWORD.length < 12) {
  throw new Error('Set ORTHANC_PASSWORD to a strong password before configuring Orthanc.');
}
config.RegisteredUsers = { teapcare: process.env.ORTHANC_PASSWORD };
config.DicomCheckCalledAet = true;
config.DicomAlwaysAllowStore = false;
config.OverwriteInstances = false;
config.SaveJobs = true;
config.MaximumStorageSize = 0;
config.MaximumPatientCount = 0;
config.LimitFindResults = 200;
if (!Array.isArray(config.Plugins) || config.Plugins.length === 0) {
  config.Plugins = ['C:/Program Files/Orthanc Server/Plugins'];
}
fs.mkdirSync(config.StorageDirectory, { recursive: true });
fs.mkdirSync(config.IndexDirectory, { recursive: true });
fs.writeFileSync(file, JSON.stringify(config, null, 2));
console.log('Orthanc configured');
