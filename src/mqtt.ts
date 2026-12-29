
import { IoTDataPlaneClient, PublishCommand } from "@aws-sdk/client-iot-data-plane";

const iot = new IoTDataPlaneClient({
	endpoint: `https://${process.env.AWS_IOT_ENDPOINT}`,
	region: process.env.AWS_IOT_REGION,  // eu-west-3
});

// Printable ASCII only, so nothing can smuggle extra CR/LF-separated commands to the modem.
const BODY_RE = /^[\x20-\x7e]{1,80}$/;

export async function send_to_mqtt(body : string, topic? : string) : Promise<void> {
	if (!topic) {
		topic = "devices/outgoing-call";
	}

	//if (typeof body !== "string" || !BODY_RE.test(body)) {
	//	throw new Error("Modem IOT message body must be 1-80 printable ASCII characters");
	//}

	await iot.send(
		new PublishCommand({
			topic: topic,
			qos: 1,
			payload: Buffer.from(JSON.stringify({ body, sent_at_ms: Date.now() })),
		}),
	);

	console.log(`published to ${topic}: ${body}`);
}

// sender: "MonCalepin",
// recipient: 33781385459
// message: `Bonjour ${contactName}, peux-tu me rappeler ?.`,
export async function send_sms(sender: string, recipient : number, message: string) {
	// https://gatewayapi.com/docs/apis/rest/

	// URL json or encoded (below)
	// curl -v "https://gatewayapi.eu/rest/mtsms" -u "%apigateway_token%": -d sender="MonCalepin"
	//  -d message="Hello World" -d recipients.0.msisdn=33781385459

	const url = "https://gatewayapi.eu/rest/mtsms";
    const token = process.env.GATEWAYAPI_TOKEN;
	const response = await fetch(url, {
		method: 'POST',
		body: JSON.stringify({
			sender,
			message,
			"recipients": [ { "msisdn": recipient } ]
		}),
		headers: {
			'Content-Type': 'application/json',
			"Authorization": `Token ${token}`,
		}
	});

	if (!response.ok) { /* Handle */ }
	if (response.body !== null) { }
	return response.ok;
}