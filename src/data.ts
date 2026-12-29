
import { S3Client, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import * as fs from "fs";

const s3Backend = true;  // false for local file system (debug only), true for S3
const s3Client = new S3Client();

// ----- S3 storage -----

async function write_json_file(bucketName : string, key : string, data : any) : Promise<void> {
	await write_text_file(bucketName, key, JSON.stringify(data, null, 2));
}    

async function write_text_file(bucketName : string, key : string, text : string) : Promise<void> {
	if (s3Backend) {
		const response = await s3Client.send(new PutObjectCommand({ Bucket: bucketName, Key: key, Body: text }));
	} else {
        await fs.promises.writeFile(key, text, "utf8");
    }
}

export async function read_json_file(bucketName : string, key : string) : Promise<any> {
    // console.log("CWD", process.cwd());
	return JSON.parse(await read_text_file(bucketName, key));
}

async function read_text_file(bucketName : string, key : string) : Promise<string> {
    if (s3Backend) {
        const response = await s3Client.send(new GetObjectCommand({ Bucket: bucketName, Key: key }));
        const txt = await response.Body?.transformToString();
        if (txt === undefined)
            throw new Error("read_text_file: undefined text.");
        return txt;
    } else {
        const txt = await fs.promises.readFile(key, "utf8");
        return txt;
    }
}

// ----- Caller ID -----

export async function set_caller_id(userId : string, callerId : string) : Promise<void> {
	if (!userId)
		throw new Error("Alexa user ID not available");
	if (!callerId)
		throw new Error("Caller ID not specified");

    var users = await read_json_file("kalepin", "users.json");
    if (!users[userId])
        users[userId] = { "contacts": {} };

    users[userId].callerId = callerId;

    await write_json_file("kalepin", "users.json", users);
}

export async function get_caller_id(userId : string) : Promise<string> {
	if (!userId)
		throw new Error("Alexa user ID not available");

    var users = await read_json_file("kalepin", "users.json");
    if (users[userId] === undefined)
        throw new Error(`userId ${userId} not found.`);

	var callerId = users[userId].callerId;
	if (callerId === undefined)
		throw new Error(`userId ${userId} caller ID not set.`);

    return callerId;
}

// ----- Contacts -----

export async function add_contact_number(userId : string, contactName : string | undefined, contactNumber : string | undefined) : Promise<void> {
	if (!userId)
		throw new Error("Alexa user ID not available");
	if (!contactName)
		throw new Error("Contact name not specified");
    if (!contactNumber)
        throw new Error("Contact number not specified");

    var users = await read_json_file("kalepin", "users.json");
    if (!users[userId])
        users[userId] = { "contacts": {} };

    users[userId].contacts[toTitleCase(contactName)] = contactNumber;

    await write_json_file("kalepin", "users.json", users);
}

export async function get_contact_number(userId : string, contactName : string | undefined) : Promise<string> {
	if (!userId)
		throw new Error("Alexa user ID not available");
	if (!contactName)
		throw new Error("Contact name not specified");

	var users = await read_json_file("kalepin", "users.json");
    if (users[userId] === undefined)
        throw new Error(`userId ${userId} not found.`);

	var contact = users[userId]?.contacts[toTitleCase(contactName)];
	if (contact === undefined)
		throw new Error(`userId ${userId} contact ${contactName} not found.`);

    return contact;
}

export function toTitleCase(txt : string) : string {
	return txt.toLowerCase().split(' ').map((word) => {
		return (word.charAt(0).toUpperCase() + word.slice(1));
	}).join(' ');
}
