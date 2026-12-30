import {
	ErrorHandler,
	HandlerInput,
	RequestHandler,
	SkillBuilders,
} from 'ask-sdk-core';

import {
	RequestEnvelope,
	Response,
	SessionEndedRequest,
} from 'ask-sdk-model';

import {
	set_caller_id,
	get_caller_id,
	add_contact_number,
	get_contact_number,
	read_json_file,
	toTitleCase,
} from './data.js';

import {
	send_to_mqtt,
} from './mqtt.js';

import { hash } from "node:crypto";

const APP_NAME = "Mon Petit Calepin";
const MSG_HELP_CALL = `Pour composer un numéro, dites 'Ouvrir ${APP_NAME}', puis, 'Avec ${APP_NAME}, composer le numéro de Maman'.\n`
const MSG_HELP_ADD = `Pour ajouter un contact, dites par exemple: 'Avec ${APP_NAME}, ajoute Mami avec le numéro 0607080900'.\n`
				+ `Pour lister les contacts enregistrés, dites: 'Avec ${APP_NAME}, lister mes contacts'.`;
				// Pour éditer vos contacts, allez sur https://app.kljh.org/calepin
const MSG_HELP_CALLER_ID = 
				`Pour associer un boitier, dites: 'Avec ${APP_NAME}, code de mon appareil 0908070605'.\n`
				// + "Pour plus d'informations, allez sur https://app.kljh.org/calepin";
const MSG_HELP = `Ce skill permet d'utiliser votre ligne fixe à la voix.\n` + MSG_HELP_CALL ;

const MSG_STOP = `Aucun appel en cours.`;
const MSG_CONTACTS_EMPTY = "Aucun contact enregistré.\n" + MSG_HELP_ADD;

const MSG_ERR_NO_CALLER_ID = "Aucun boitier connecté associé à votre compte Alexa.\n" + MSG_HELP_CALLER_ID;
const MSG_ERR_CONTACT = "Erreur lors de l'énumération des contacts.";
const MSG_ERR_NEW_CONTACT = "Erreur lors de l'enregistrement d'un nouveau contact.";

/*

https://developer.amazon.com/en-US/docs/alexa/alexa-skills-kit-sdk-for-nodejs/develop-your-first-skill.html
https://developer.amazon.com/en-US/docs/alexa/alexa-skills-kit-sdk-for-nodejs/handle-requests.html
https://developer.amazon.com/en-US/docs/alexa/custom-skills/standard-built-in-intents.html
https://developer.amazon.com/en-US/docs/alexa/custom-skills/host-a-custom-skill-as-an-aws-lambda-function.html
https://developer.amazon.com/en-US/docs/alexa/custom-skills/test-and-debug-a-custom-skill.html

https://gist.github.com/habuma/675a4efb4a657391a4b0159e9fda78f5?permalink_comment_id=4303650

Types of request

 -	LaunchRequest
 -	SessionEndedRequest
 -	IntentRequest

Supported Intent requests :

	AMAZON.HelpIntent	-	Required
	Provides help about how to use the skill.
	Utterances : Help me, Aide-moi (fr)

	AMAZON.CancelIntent	-	Required
	Lets the user cancel a transaction or task (but remain in the skill)
	Utterances : Cancel, Never mind, Annule (fr)

	AMAZON.StopIntent	-	Required
	Exits the skill.
	Utterances : Stop, Arr�te

	AMAZON.NavigateHomeIntent	-	Required (but with default implementatoin)
	Active only on screen devices where it exits the skill and returns customers to the home screen.
	Utterances : Alexa, go to the home screen

	ComposeNumero
	Dial a phone number from Name.
	Utterances : Alexa, va chercher {AMAZON.FirstName}


*/


// ----- LaunchRequest -----

const LaunchRequestHandler : RequestHandler = {
	canHandle(handlerInput : HandlerInput) : boolean {
		const request = handlerInput.requestEnvelope.request;
		return request.type === 'LaunchRequest';
	},
	handle(handlerInput : HandlerInput) : Response {
		const speechText = "Carnet d'adresse ouvert.\n" + MSG_HELP_CALL;  // add owner and number of contacts to message

		return handlerInput.responseBuilder
			.speak(speechText)
			.reprompt(speechText)
			.withSimpleCard(APP_NAME, speechText)  // title & text
			.getResponse();
	},
};



// ----- SessionEndedRequestHandler -----

const SessionEndedRequestHandler : RequestHandler = {
	canHandle(handlerInput : HandlerInput) : boolean {
		const request = handlerInput.requestEnvelope.request;
		return request.type === 'SessionEndedRequest';
	},
	handle(handlerInput : HandlerInput) : Response {
		console.log(`Session ended with reason: ${(handlerInput.requestEnvelope.request as SessionEndedRequest).reason}`);
		return handlerInput.responseBuilder.getResponse();
	},
};



// ----- IntentRequests -----

const HelpIntentHandler : RequestHandler = {
	canHandle(handlerInput : HandlerInput) : boolean {
		const request = handlerInput.requestEnvelope.request;
		return request.type === 'IntentRequest'
			&& request.intent.name === 'AMAZON.HelpIntent';
	},
	handle(handlerInput : HandlerInput) : Response {
		const speechText = MSG_HELP;

		return handlerInput.responseBuilder
			.speak(speechText)
			.reprompt(speechText)
			.withSimpleCard(APP_NAME, speechText)
			.getResponse();
	},
};

const CancelAndStopIntentHandler : RequestHandler = {
	canHandle(handlerInput : HandlerInput) : boolean {
		const request = handlerInput.requestEnvelope.request;
		return request.type === 'IntentRequest'
			&& (request.intent.name === 'AMAZON.CancelIntent'
				 || request.intent.name === 'AMAZON.StopIntent');
	},
	async handle(handlerInput : HandlerInput) : Promise<Response> {
		const speechText = MSG_STOP;
		await send_to_mqtt(`ATH`);
	
		return handlerInput.responseBuilder
			.speak(speechText)
			.withSimpleCard(APP_NAME, speechText)
			.withShouldEndSession(true)
			.getResponse();
	},
};

const RegisterIntentHandler : RequestHandler = {
	canHandle(handlerInput : HandlerInput) : boolean {
		const request = handlerInput.requestEnvelope.request;
		return request.type === 'IntentRequest'
			&& (
				request.intent.name === 'Register'
				|| request.intent.name === 'Pairing'
                || request.intent.name === 'PairingDevice'
			);
	},
	async handle(handlerInput : HandlerInput) : Promise<Response> {
		const request = handlerInput.requestEnvelope.request;
		const alexaId = get_alexa_id(handlerInput);

		var speechText : string | undefined = undefined;
		try {
			var callerId : string | undefined = undefined;
			
			if (request.type !== 'IntentRequest')
				throw new Error("request.type !== 'IntentRequest'");

			if (request.intent.slots === undefined)
				throw new Error("request.intent.slots === undefined");

			var callerIdSlot = request.intent.slots["DeviceKey"] 
                || request.intent.slots["callerId"] || request.intent.slots["CallerId"]
				|| request.intent.slots["landlineNumber"] || request.intent.slots["LandlineNumber"];
			callerId = callerIdSlot?.value;

			throwIfUndefined(callerId, "callerId");
			check_caller_id(callerId);
			await set_caller_id(alexaId, callerId);
			
			speechText = `Boitier de numérotation connecté numéro ${callerId} enregistré.`;
		
		} catch (ex: Error | any) {
			speechText = `Echec de l'enregistrement. ${ex?.message}`;
		}

		return handlerInput.responseBuilder
			.speak(speechText)
			.withSimpleCard(APP_NAME, speechText)
			.getResponse();
	},
};

const ListContactsIntentHandler : RequestHandler = {
	canHandle(handlerInput : HandlerInput) : boolean {
		const request = handlerInput.requestEnvelope.request;
		return request.type === 'IntentRequest'
			&& request.intent.name === 'ListContacts';
	},
	async handle(handlerInput : HandlerInput) : Promise<Response> {
		console.log("handlerInput", handlerInput);
		console.log("requestEnvelope", handlerInput.requestEnvelope);

		var speechText: string = "";
		var displayText: string = "";
		try {

			const request = handlerInput.requestEnvelope.request;
			const alexaId = get_alexa_id(handlerInput);

			// https://developer.amazon.com/en-US/docs/alexa/custom-skills/speech-synthesis-markup-language-ssml-reference.html
        	speechText = `<speak>Votre identifiant Alexa: <say-as interpret-as='spell-out'>${alexaId}</say-as> </speak>`;
        	displayText = `Votre identifiant Alexa: ${alexaId}.`;
			
			var users = await read_json_file("kalepin", "users.json");
			console.log("users", users);
			var contacts = users[alexaId]?.contacts;
            if (!contacts) {
                speechText = MSG_CONTACTS_EMPTY + "\n" + speechText;
                displayText = MSG_CONTACTS_EMPTY + "\n" + displayText;
            } else {
				var contact_names = Object.keys(contacts); // .map((name) => toTitleCase(name));
				speechText = "Vos contacts:" + "\n" + contact_names.join(", ") + ".";
                displayText = "Vos contacts:" + "\n" + contact_names.join(", ") + "." + "\n" + displayText;
            }
        }
        catch (ex) {
            console.log("ListContactsIntentHandler", ex);
            speechText = MSG_ERR_CONTACT + "\n" + speechText + "\n" + ex;
			displayText = MSG_ERR_CONTACT + "\n" + displayText + "\n" + ex;
        }

        return handlerInput.responseBuilder
			.speak(speechText)
			.withSimpleCard(APP_NAME, displayText)
			.getResponse();
	},
};

const AddContactIntentHandler : RequestHandler = {
	canHandle(handlerInput : HandlerInput) : boolean {
		const request = handlerInput.requestEnvelope.request;
		return request.type === 'IntentRequest'
			&& (
				request.intent.name === 'AjouteNumero'
				|| request.intent.name === 'AddContact' );
	},
	async handle(handlerInput : HandlerInput) : Promise<Response> {
		var speechText: string = "";
		try {
			const request = handlerInput.requestEnvelope.request;
			const alexaId = get_alexa_id(handlerInput);

			if (request.type !== 'IntentRequest')
				throw new Error("request.type !== 'IntentRequest'");

			if (request.intent.slots === undefined)
				throw new Error("request.intent.slots === undefined");

			var contactNameSlot = request.intent.slots["ContactName"] || request.intent.slots["contactName"];
			var contactNumberSlot = request.intent.slots["ContactNumber"] || request.intent.slots["contactNumber"];
			var contactName = contactNameSlot?.value;
			var contactNumber = contactNumberSlot?.value;

			await add_contact_number(alexaId, contactName, contactNumber);

			throwIfUndefined(contactName, "contactName");
			speechText = `Nouveau contact ${toTitleCase(contactName)} ajouté : ${contactNumber}.\n` + MSG_HELP_CALL;

		} catch (ex) {
            console.log("AddContactIntentHandler", ex);
            speechText = MSG_ERR_NEW_CONTACT + "\n" + ex;
        }

		return handlerInput.responseBuilder
			.speak(speechText)
			.withSimpleCard(APP_NAME, speechText)
			.getResponse();
	},
};

const DialNumberIntentHandler : RequestHandler = {
	canHandle(handlerInput : HandlerInput) : boolean {
		const request = handlerInput.requestEnvelope.request;
		return request.type === 'IntentRequest'
			&& (
				request.intent.name === 'AskWeatherIntent'
				|| request.intent.name === 'ComposeNumero'
				|| request.intent.name === 'CallContact'
			);
	},
	async handle(handlerInput : HandlerInput) : Promise<Response> {
		const request = handlerInput.requestEnvelope.request;
		const alexaId = get_alexa_id(handlerInput);

		var speechText : string | undefined = undefined;
		try {

			var callerId : string | undefined = undefined;
			var contactName : string | undefined = undefined;
			var contactNumber : string | undefined = undefined;
			
			if (request.type !== 'IntentRequest')
				throw new Error("request.type !== 'IntentRequest'");

			if (request.intent.slots === undefined)
				throw new Error("request.intent.slots === undefined");

			var contactNameSlot = request.intent.slots["ContactName"] || request.intent.slots["contactName"];
			if (contactNameSlot !== undefined) {
				var contactName = contactNameSlot?.value;
				try { contactNumber = await get_contact_number(alexaId, contactName);
				} catch (ex) {} // console.log("get_contact_number", ex); }
			} else {
				var contactNumberSlot = request.intent.slots["ContactNumber"] || request.intent.slots["contactNumber"];
				contactNumber = contactNumberSlot?.value;
			}
			
			try { callerId = await get_caller_id(alexaId);
			} catch (ex) {} // console.log("get_caller_id", ex); }

			throwIfUndefined(contactName, "contactName");
			
			if (!contactNumber) {
				speechText = `Contact ${toTitleCase(contactName)} non trouvé dans votre carnet d'adresse.\n` + MSG_HELP_ADD;
			} else if (!callerId) {
				speechText = MSG_ERR_NO_CALLER_ID;
			} else {
				speechText = `Je joins ${toTitleCase(contactName)} au ${contactNumber}.`;
			
				// var bSent = await send_text("MonCalepin", 33_781_385459,
				// 	`Bonjour ${toTitleCase(contactName)}, peux-tu me rappeler ?.`);
				// if (!bSent)
				// 	speechText = `Echec de l'envoi du message à ${toTitleCase(contactName)}.`;
				console.log(speechText);
				
				var bOk = await try_dial_number(contactName, contactNumber);
				if (!bOk)
					speechText = `Echec de la numérotation du numéro de ${toTitleCase(contactName)} ${contactNumber}.`;
			}
		} catch (ex: Error | any) {
			console.log("DialNumberIntentHandler", ex);
			if (!speechText)
				speechText = `Echec de la numérotation. ${ex?.message}`;
		}

		return handlerInput.responseBuilder
			.speak(speechText)
			.withSimpleCard(APP_NAME, speechText)
			.getResponse();
	},
};

const DialRecentIntentHandler : RequestHandler = {
	canHandle(handlerInput : HandlerInput) : boolean {
		const request = handlerInput.requestEnvelope.request;
		return request.type === 'IntentRequest'
			&& ( request.intent.name === 'ComposeRecent'
			|| request.intent.name === 'CallAgain' ) ;
	},
	handle(handlerInput : HandlerInput) : Response {
		const request = handlerInput.requestEnvelope.request;
		const speechText = `Je recompose le numero.`;

		return handlerInput.responseBuilder
			.speak(speechText)
			.withSimpleCard(APP_NAME, speechText)
			.getResponse();
	},
};

const YesIntentHandler : RequestHandler = {
    canHandle(handlerInput : HandlerInput) : boolean {
        const request = handlerInput.requestEnvelope.request;
		return request.type === 'IntentRequest'
            && request.intent.name === 'AMAZON.YesIntent';
    },
    handle(handlerInput : HandlerInput) : Response {
		// we lookup what was the previous prompt/question by Alexa (saved with setQuestion()
		if (handlerInput.attributesManager.getSessionAttributes().questionAsked === 'RedialLastNumber')
		{
			// When handling the yes and no intents, be sure to clear out the session attribute to avoid a mishandling of subsequent yes/no.
			setQuestion(handlerInput, undefined);
		}

        return handlerInput.responseBuilder
			.speak("J'appelle")
			// .withSimpleCard(APP_NAME, speechText)
			.getResponse();
    }
}

const NoIntentHandler : RequestHandler = {
    canHandle(handlerInput : HandlerInput) : boolean {
        const request = handlerInput.requestEnvelope.request;
		return request.type === 'IntentRequest'
            && request.intent.name === 'AMAZON.NoIntent';
    },
    handle(handlerInput : HandlerInput) : Response {
        return handlerInput.responseBuilder
			.speak("Ok")
			// .withSimpleCard(APP_NAME, speechText)
			.getResponse();
    }
}

function setQuestion(handlerInput : HandlerInput, questionAsked? : string) : void {
	const sessionAttributes = handlerInput.attributesManager.getSessionAttributes();
	sessionAttributes.questionAsked = questionAsked;
	handlerInput.attributesManager.setSessionAttributes(sessionAttributes);
}


// ----- Error Handler -----

const ErrorHandler : ErrorHandler = {
	canHandle(handlerInput : HandlerInput, error : Error ) : boolean {
		return true;
	},
	handle(handlerInput : HandlerInput, error : Error) : Response {
		console.log(`Error handled: ${error.message}`);
		console.log(`Error stack: ${error.stack}`);

		const requestAttributes = handlerInput.attributesManager.getRequestAttributes();
		const speechText = 'Sorry, I don\'t comprendre your command. Please say it again.';
		// requestAttributes.t('ERROR_MESSAGE') requestAttributes.t is not a function

		return handlerInput.responseBuilder
			.speak(speechText)
			.withSimpleCard(APP_NAME, error.message)
			.reprompt(speechText)
			.getResponse();
	}
};

const skill = SkillBuilders.custom()
	.addRequestHandlers(
		LaunchRequestHandler,
		RegisterIntentHandler,
		ListContactsIntentHandler,
		AddContactIntentHandler,
		DialNumberIntentHandler,
		DialRecentIntentHandler,
		YesIntentHandler,
		NoIntentHandler,
		HelpIntentHandler,
		CancelAndStopIntentHandler,
		SessionEndedRequestHandler,
	)
	.addErrorHandlers(ErrorHandler)
	.create();

export const handler = async (event : RequestEnvelope, context? : any) => skill.invoke(event, context);

// utility functions

function get_alexa_id(handlerInput : HandlerInput) : string {	
	const alexaUserId = handlerInput.requestEnvelope.session?.user?.userId;
	// console.log("alexaUserId", alexaUserId);
	if (alexaUserId === undefined)
		throw new Error("Alexa userId not available");

	// const alexaShortId : string = alexaUserId.split(".").pop() || alexaUserId;
	const alexaShortId = hash("sha256", alexaUserId, "hex").substring(0, 18);
	return alexaShortId;
}

async function async_sleep(ms : number) : Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

async function try_dial_number(contactName? : string, contactNumber? : string) : Promise<boolean> {
	try {
		if (!contactNumber)
			throw new Error("Contact number not specified");
		await send_to_mqtt(`ATD ${contactNumber};`);
		await async_sleep(10000);
		await send_to_mqtt(`ATH`);
		return true;
	} catch (ex) {
		console.log("send_to_mqtt", ex);
		return false;
	}
}

function throwIfUndefined<T>(x: T | undefined, name: string): asserts x is T {
    if (typeof x === "undefined") throw new Error(`Unexpected undefined value for ${name}`);
}

function check_caller_id(callerId: string) {
	if (callerId !== "0235976730")
		throw new Error(`Le numéro d'enregistrement ${callerId} n'est pas valide. Verifiez l'étiquette sous le boitier connecté.`);
}
