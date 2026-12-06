using System.Diagnostics.CodeAnalysis;
using Application.Api;
using Application.Models;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using NSwag.Annotations;
using Tools.Exceptions.Errors;

namespace Application.Features.RegistrationRequests.UpdateRegistrationRequest
{
    [ExcludeFromCodeCoverage]
    [ApiController]
    [Route("registration-requests")]
    [OpenApiTag("registration-requests")]
    public class UpdateRegistrationRequestController : ApiControllerBase
    {
        /// <summary>
        /// Update a registration request
        /// </summary>
        /// <param name="id"></param>
        /// <param name="formData"></param>
        /// <param name="cancellationToken"></param>
        /// <returns></returns>
        [HttpPut("{id}")]
        [OpenApiOperation("UpdateRegistrationRequest", "Met à jour une demande d'enrôlement.", "")]
        [ProducesResponseType(StatusCodes.Status200OK, Type = typeof(Result<Guid>))]
        [ProducesResponseType(StatusCodes.Status400BadRequest, Type = typeof(Result<Error>))]
        [ProducesResponseType(StatusCodes.Status401Unauthorized, Type = typeof(Result<Error>))]
        [ProducesResponseType(StatusCodes.Status403Forbidden, Type = typeof(Result<Error>))]
        [ProducesResponseType(StatusCodes.Status404NotFound, Type = typeof(Result<Error>))]
        public Task<Result<Guid>> UpdateRegistrationRequestAsync(
            [FromRoute] Guid id,
            [FromForm] UpdateRegistrationRequestFromData formData,
            CancellationToken cancellationToken
        )
        {
            var registrationRequest = formData.GetRegistrationRequestData();
            if (registrationRequest != null)
            {
                registrationRequest.Id = id;
            }

            var command = new UpdateRegistrationRequestCommand
            {
                RegistrationRequest = registrationRequest,
                IdentityDocument = formData.IdentityDocument,
                ResidenceCertificate = formData.ResidenceCertificate,
                Photo = formData.Photo,
            };

            return Mediator.Send(command, cancellationToken);
        }
    }
}
