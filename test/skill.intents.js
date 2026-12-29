import { handler } from '../lambda/index.js';

const USER_ID = 'ABCDEFGH12345678';
const CONTACT_NAME = 'Annette';
const CONTACT_NUMBER = '01020030405';

// Minimal Alexa request envelope for the ListContacts intent.
export function makeRequestEnvelope(intent, userId = USER_ID) {
    const user = { userId };
    const application = { applicationId: 'amzn1.ask.skill.test' };
    return {
        version: '1.0',
        session: { new: true, sessionId: 'session-1', application, user },
        context: {
            System: {
                application,
                user,
                device: { deviceId: 'device-1', supportedInterfaces: {} },
                apiEndpoint: 'https://api.eu.amazonalexa.com',
            },
        },
        request: {
            type: 'IntentRequest',
            requestId: 'request-1',
            timestamp: new Date().toISOString(),
            locale: 'fr-FR',
            intent,
        },
    };
}

function makeListContactsIntent() {
    return {
        name: 'ListContacts', 
        confirmationStatus: 'NONE', 
        slots: {} };
}

function makeAddContactIntent(contactName, contactNumber) {
    return {
        name: "AddContact",
        confirmationStatus: "NONE",
        slots: {
            "ContactName": {
                "name": "ContactName",
                "value": contactName,
                "confirmationStatus": "NONE",
                "source": "USER",
                "slotValue": {
                    "type": "Simple",
                    "value": contactName
                }
            },
            "ContactNumber": {
                "name": "ContactNumber",
                "value": contactNumber,
                "confirmationStatus": "NONE",
                "source": "USER",
                "slotValue": {
                    "type": "Simple",
                    "value": contactNumber
                }
            }
        }
    };
}

function makeCallContactIntent(contactName) {
    return {
        name: "CallContact",
        confirmationStatus: "NONE",
        slots: {
            "ContactName": {
                "name": "ContactName",
                "value": contactName,
                "confirmationStatus": "NONE",
                "source": "USER",
                "slotValue": {
                    "type": "Simple",
                    "value": contactName
                }
            }
        }
    };
}

function makeRegisterIntent(callerId) {
    return {
        name: "Register",
        confirmationStatus: "NONE",
        slots: {
            "LandlineNumber": {
                "name": "LandlineNumber",
                "value": callerId,
                "confirmationStatus": "NONE",
                "source": "USER",
                "slotValue": {
                    "type": "Simple",
                    "value": callerId
                }
            }
        }
    };
}

let reqList = makeRequestEnvelope(makeListContactsIntent());
let reqAdd = makeRequestEnvelope(makeAddContactIntent(CONTACT_NAME, CONTACT_NUMBER));
let reqCall = makeRequestEnvelope(makeCallContactIntent(CONTACT_NAME));
let reqRegister = makeRequestEnvelope(makeRegisterIntent("0102030405"));

var res = await handler(reqCall);
console.log(res.response.outputSpeech.ssml, "\n");

var res = await handler(reqAdd);
console.log(res.response.outputSpeech.ssml, "\n");

var res = await handler(reqCall);
console.log(res.response.outputSpeech.ssml, "\n");

var res = await handler(reqRegister);
console.log(res.response.outputSpeech.ssml, "\n");

