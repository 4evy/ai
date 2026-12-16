import { guideExample } from "@ai/toolkit/guide/guide";
import * as v from "valibot";
import { coordinationRequestSchema } from "../../protocol/coordination";
import { createWorkflowSchemas } from "../../protocol/workflow/schemas";
import { createConnectionParameters } from "../tools/schemas/connection";
import { createDesktopParameters } from "../tools/schemas/desktop";
import { createFileParameters } from "../tools/schemas/files";
import { createHelperParameters } from "../tools/schemas/helper";
import { createJobParameters } from "../tools/schemas/jobs";
import { scratchParameters } from "../tools/schemas/scratch";
import { createSudoParameters } from "../tools/schemas/sudo";
import inputs from "./data/examples.json";

const { workflowOutputSchema } = createWorkflowSchemas(v.unknown());

const { runParameters, batchParameters, jobParameters } = createJobParameters();
const runFields = runParameters.pipe[0];
const { connectParameters } = createConnectionParameters();
const { desktopParameters, screenshotParameters, inputParameters } =
  createDesktopParameters();
const { readParameters, editParameters } = createFileParameters();
const { parameters: helperParameters } = createHelperParameters();
const { sudoParameters } = createSudoParameters();

const placeholders = new Map([
  [inputs.coordination.claimWork.work, "WORK_ID"],
  [inputs.scratch.inspectWorkspace.workspace, "WORKSPACE_ID"],
  [inputs.files.editFile.expectedHash, "FULL_FILE_SHA256"],
]);
const coordinates = new Map([
  [0, "OBSERVED_X"],
  [1, "OBSERVED_Y"],
]);

function example(
  schema: v.GenericSchema,
  input: unknown,
  multiline = false,
  replacements: ReadonlyMap<unknown, string> = placeholders,
): string {
  return guideExample(schema, input, { multiline, replacements });
}

export function localRunContext(cwd: string): string {
  return example(v.pick(runFields, ["cwd"]), { cwd });
}

export const EXAMPLES = {
  connect: {
    connectTarget: example(connectParameters, inputs.connect.connectTarget),
  },
  helper: {
    inspectHelper: example(helperParameters, inputs.helper.inspectHelper),
    planHelper: example(helperParameters, inputs.helper.planHelper),
  },
  files: {
    readFileRange: example(readParameters, inputs.files.readFileRange),
    editFile: example(editParameters, inputs.files.editFile, true),
  },
  desktop: {
    inspectDesktop: example(desktopParameters, inputs.desktop.inspectDesktop),
    authorizeDesktop: example(desktopParameters, inputs.desktop.authorizeDesktop),
    releaseWorkspace: example(desktopParameters, inputs.desktop.releaseWorkspace),
  },
  screenshots: {
    captureFrame: example(screenshotParameters, inputs.screenshots.captureFrame),
  },
  input: {
    clickFrame: example(inputParameters, inputs.input.clickFrame, true, coordinates),
  },
  coordination: {
    snapshot: example(coordinationRequestSchema, inputs.coordination.snapshot),
    historySnapshot: example(
      coordinationRequestSchema,
      inputs.coordination.historySnapshot,
    ),
    createWork: example(coordinationRequestSchema, inputs.coordination.createWork),
    claimWork: example(coordinationRequestSchema, inputs.coordination.claimWork),
    releaseWork: example(coordinationRequestSchema, inputs.coordination.releaseWork),
    linkJob: example(coordinationRequestSchema, inputs.coordination.linkJob),
  },
  scratch: {
    createWorkspace: example(scratchParameters, inputs.scratch.createWorkspace),
    inspectWorkspace: example(scratchParameters, inputs.scratch.inspectWorkspace),
    removeWorkspace: example(scratchParameters, inputs.scratch.removeWorkspace),
  },
  run: {
    environmentPaths: example(
      v.pick(runFields, ["cwd", "envFiles"]),
      inputs.run.environmentPaths,
    ),
    shellCommand: example(runParameters, inputs.run.shellCommand, true),
    environmentConfig: example(runParameters, inputs.run.environmentConfig, true),
    literalSearch: example(runParameters, inputs.run.literalSearch, true),
    argumentVector: example(runParameters, inputs.run.argumentVector, true),
    commandInput: example(runParameters, inputs.run.commandInput, true),
    packageLoop: example(runParameters, inputs.run.packageLoop, true),
    parsedScript: example(runParameters, inputs.run.parsedScript, true),
    stdoutJson: example(runParameters, inputs.run.stdoutJson, true),
    pipeline: example(runParameters, inputs.run.pipeline, true),
    typedQuery: example(runParameters, inputs.run.typedQuery, true),
    effectQueries: example(runParameters, inputs.run.effectQueries, true),
    liveQuery: example(runParameters, inputs.run.liveQuery, true),
    dependentBatch: example(batchParameters, inputs.run.dependentBatch, true),
    commandReady: example(v.pick(runFields, ["ready"]), inputs.run.commandReady),
    httpReady: example(v.pick(runFields, ["ready"]), inputs.run.httpReady),
    parsedOutput: example(workflowOutputSchema, inputs.run.parsedOutput, true),
  },
  jobs: {
    jobStatus: example(jobParameters, inputs.jobs.jobStatus),
    jobLogs: example(jobParameters, inputs.jobs.jobLogs),
    stepStatus: example(jobParameters, inputs.jobs.stepStatus),
    inputReceipt: example(jobParameters, inputs.jobs.inputReceipt),
  },
  sudo: {
    sudoIdentity: example(sudoParameters, inputs.sudo.sudoIdentity),
  },
  interactive: {
    terminalLaunch: example(runParameters, inputs.interactive.terminalLaunch, true),
    reply: example(jobParameters, inputs.interactive.reply),
    checkedKey: example(jobParameters, inputs.interactive.checkedKey, true),
    checkedSequence: example(jobParameters, inputs.interactive.checkedSequence, true),
  },
};
