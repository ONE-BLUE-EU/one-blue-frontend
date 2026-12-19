import React from "react";
import { FileDownload } from "@civicactions/data-catalog-components";
import { getResourceFormat } from "./summary";

const ResourceTemplate = ({ resource }) => {
  const format = getResourceFormat(resource);
  const downloadURL = resource.data?.downloadURL || "";
  const accessURL = resource.data?.accessURL || downloadURL;
  return (
    <div id={`resource_${resource.identifier}`}>
      <FileDownload title={resource.data?.title} format={format} downloadURL={downloadURL || accessURL} />
    </div>
  );
};

export default ResourceTemplate;
